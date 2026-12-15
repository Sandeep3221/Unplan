BEGIN;

SET LOCAL search_path TO public;

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('EXPERIENCES', 'PARTICIPATION', 'COMMUNITIES', 'SOCIAL', 'MESSAGING', 'REMINDERS', 'ACCOUNT');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM (
    'EXPERIENCE_CANCELLED',
    'EXPERIENCE_UPDATED',
    'EXPERIENCE_REMINDER_24H',
    'EXPERIENCE_REMINDER_1H',
    'PARTICIPATION_REQUESTED',
    'PARTICIPATION_APPROVED',
    'PARTICIPATION_REJECTED',
    'PARTICIPATION_REMOVED',
    'PARTICIPATION_WITHDRAWN',
    'COMMUNITY_JOIN_REQUESTED',
    'COMMUNITY_JOIN_APPROVED',
    'COMMUNITY_JOIN_REJECTED',
    'COMMUNITY_MEMBER_REMOVED',
    'COMMUNITY_ROLE_CHANGED',
    'COMMUNITY_ANNOUNCEMENT',
    'COMMUNITY_ARCHIVED',
    'POST_LIKED',
    'POST_COMMENTED',
    'DIRECT_MESSAGE_REQUESTED',
    'DIRECT_MESSAGE_ACCEPTED',
    'NEW_DIRECT_MESSAGE',
    'NEW_EXPERIENCE_MESSAGE',
    'NEW_COMMUNITY_MESSAGE',
    'ACCOUNT_ESSENTIAL_NOTICE'
);

-- CreateEnum
CREATE TYPE "NotificationOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "ScheduledReminderType" AS ENUM ('REMINDER_24H', 'REMINDER_1H');

-- CreateEnum
CREATE TYPE "ScheduledReminderStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'CANCELLED', 'SKIPPED', 'FAILED');

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "actorId" UUID,
    "category" "NotificationCategory" NOT NULL,
    "type" "NotificationType" NOT NULL,
    "experienceId" UUID,
    "communityId" UUID,
    "postId" UUID,
    "conversationId" UUID,
    "groupingKey" VARCHAR(160),
    "dedupKey" VARCHAR(190) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
    "pushEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationEvent" (
    "id" UUID NOT NULL,
    "eventType" "NotificationType" NOT NULL,
    "payload" JSONB NOT NULL,
    "dedupKey" VARCHAR(190) NOT NULL,
    "status" "NotificationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseExpiresAt" TIMESTAMPTZ(3),
    "processedAt" TIMESTAMPTZ(3),
    "lastError" VARCHAR(300),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NotificationEvent_attemptCount_check" CHECK ("attemptCount" >= 0)
);

-- CreateTable
CREATE TABLE "ScheduledReminder" (
    "id" UUID NOT NULL,
    "experienceId" UUID NOT NULL,
    "reminderType" "ScheduledReminderType" NOT NULL,
    "scheduledFor" TIMESTAMPTZ(3) NOT NULL,
    "status" "ScheduledReminderStatus" NOT NULL DEFAULT 'PENDING',
    "dedupKey" VARCHAR(190) NOT NULL,
    "leaseExpiresAt" TIMESTAMPTZ(3),
    "processedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ScheduledReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "deviceLabel" VARCHAR(80),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupKey_key" ON "Notification"("dedupKey");

-- CreateIndex
CREATE INDEX "Notification_recipientId_createdAt_id_idx" ON "Notification"("recipientId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Notification_recipientId_readAt_createdAt_idx" ON "Notification"("recipientId", "readAt", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Notification_recipientId_category_createdAt_id_idx" ON "Notification"("recipientId", "category", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Notification_recipientId_groupingKey_readAt_idx" ON "Notification"("recipientId", "groupingKey", "readAt");

-- CreateIndex
CREATE INDEX "Notification_readAt_createdAt_idx" ON "Notification"("readAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_userId_category_key" ON "NotificationPreference"("userId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationEvent_dedupKey_key" ON "NotificationEvent"("dedupKey");

-- CreateIndex
CREATE INDEX "NotificationEvent_status_nextAttemptAt_createdAt_idx" ON "NotificationEvent"("status", "nextAttemptAt", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationEvent_status_leaseExpiresAt_idx" ON "NotificationEvent"("status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "NotificationEvent_status_processedAt_idx" ON "NotificationEvent"("status", "processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledReminder_dedupKey_key" ON "ScheduledReminder"("dedupKey");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledReminder_experienceId_reminderType_key" ON "ScheduledReminder"("experienceId", "reminderType");

-- CreateIndex
CREATE INDEX "ScheduledReminder_status_scheduledFor_idx" ON "ScheduledReminder"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "ScheduledReminder_status_leaseExpiresAt_idx" ON "ScheduledReminder"("status", "leaseExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_createdAt_idx" ON "PushSubscription"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledReminder" ADD CONSTRAINT "ScheduledReminder_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
