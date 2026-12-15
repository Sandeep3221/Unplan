import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { PushDeliveryService } from "./notifications.push.ts";
import {
  cleanupNotificationData,
  processDueReminders,
  processPendingNotificationEvents,
  type SafeLogger,
} from "./notifications.processor.ts";

export interface NotificationWorkerHandle {
  stop(): Promise<void>;
}

export function startNotificationWorker(options: {
  db: PrismaClient;
  pushService?: PushDeliveryService;
  logger: SafeLogger;
  outboxIntervalMs: number;
  reminderIntervalMs: number;
  retentionDays: number;
}): NotificationWorkerHandle {
  let stopped = false;
  let outboxInFlight: Promise<void> | null = null;
  let reminderInFlight: Promise<void> | null = null;
  let lastCleanupAt = 0;

  async function runOutboxTick() {
    if (stopped || outboxInFlight) return;
    outboxInFlight = (async () => {
      try {
        await processPendingNotificationEvents(options.db, {
          batchSize: 20,
          pushService: options.pushService,
          logger: options.logger,
        });
      } catch (error) {
        options.logger.error(
          { err: error instanceof Error ? error.message : "unknown" },
          "Notification outbox tick failed"
        );
      } finally {
        outboxInFlight = null;
      }
    })();
    await outboxInFlight;
  }

  async function runReminderTick() {
    if (stopped || reminderInFlight) return;
    reminderInFlight = (async () => {
      try {
        await processDueReminders(options.db, {
          batchSize: 25,
          logger: options.logger,
        });

        const nowMs = Date.now();
        if (nowMs - lastCleanupAt > 6 * 60 * 60 * 1000) {
          lastCleanupAt = nowMs;
          await cleanupNotificationData(options.db, options.retentionDays);
        }
      } catch (error) {
        options.logger.error(
          { err: error instanceof Error ? error.message : "unknown" },
          "Scheduled reminder tick failed"
        );
      } finally {
        reminderInFlight = null;
      }
    })();
    await reminderInFlight;
  }

  const outboxTimer = setInterval(() => {
    void runOutboxTick();
  }, options.outboxIntervalMs);
  outboxTimer.unref();

  const reminderTimer = setInterval(() => {
    void runReminderTick();
  }, options.reminderIntervalMs);
  reminderTimer.unref();

  // Run initial pass soon after startup without blocking HTTP listen
  const startupTimer = setTimeout(() => {
    void runOutboxTick();
    void runReminderTick();
  }, 1500);
  startupTimer.unref();

  return {
    async stop() {
      stopped = true;
      clearTimeout(startupTimer);
      clearInterval(outboxTimer);
      clearInterval(reminderTimer);
      await Promise.allSettled([outboxInFlight, reminderInFlight].filter(Boolean));
    },
  };
}
