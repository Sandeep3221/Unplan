import "dotenv/config";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { readEnv } from "../config/env.ts";
import { lockPlatformAccounts } from "../modules/auth/admin.ts";
import { AppError } from "../lib/http-error.ts";
import { createPrismaClient } from "../lib/prisma.ts";

export interface BootstrapResult {
  userId: string;
  username: string;
  previousRole: string;
  role: string;
}

export async function bootstrapSuperAdmin(db: PrismaClient, rawUsername: string): Promise<BootstrapResult> {
  const username = rawUsername.trim().toLowerCase();
  if (!username) {
    throw new AppError(400, "INVALID_USERNAME", "A valid username is required.");
  }

  return db.$transaction(async (tx) => {
    await lockPlatformAccounts(tx);
    const existingSuperAdmins = await tx.user.count({
      where: { role: "SUPER_ADMIN" },
    });
    if (existingSuperAdmins > 0) {
      throw new AppError(
        409,
        "SUPER_ADMIN_EXISTS",
        "Bootstrap refused: a SUPER_ADMIN account already exists.",
      );
    }

    const user = await tx.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        role: true,
        status: true,
        onboardingComplete: true,
      },
    });

    if (!user || !user.username) {
      throw new AppError(404, "USER_NOT_FOUND", `No application account found for username "${username}".`);
    }
    if (user.status !== "ACTIVE") {
      throw new AppError(409, "USER_NOT_ACTIVE", "Target account must be ACTIVE before promotion.");
    }
    if (!user.onboardingComplete) {
      throw new AppError(409, "USER_NOT_ONBOARDED", "Target account must complete onboarding first.");
    }

    const updated = await tx.user.update({
      where: { id: user.id },
      data: { role: "SUPER_ADMIN" },
      select: { id: true, username: true, role: true },
    });

    await tx.adminAuditLog.create({
      data: {
        actorId: user.id,
        action: "SUPER_ADMIN_BOOTSTRAP",
        targetType: "USER",
        targetRef: user.id,
        metadata: {
          username: updated.username,
          previousRole: user.role,
          resultingRole: updated.role,
        },
      },
    });

    return {
      userId: updated.id,
      username: updated.username ?? username,
      previousRole: user.role,
      role: updated.role,
    };
  });
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      username: { type: "string" },
    },
  });

  if (!values.username) {
    console.error("Usage: npm run admin:bootstrap -- --username <existing-username>");
    process.exitCode = 1;
    return;
  }

  const config = readEnv();
  if (!config.DATABASE_URL) {
    console.error("DATABASE_URL must be configured in backend/.env to run admin:bootstrap.");
    process.exitCode = 1;
    return;
  }

  const prisma = createPrismaClient(config.DATABASE_URL);
  try {
    const result = await bootstrapSuperAdmin(prisma, values.username);
    console.log(
      `Promoted @${result.username} (${result.userId}) from ${result.previousRole} to ${result.role}. Audit entry recorded.`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Failed to bootstrap SUPER_ADMIN.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isEntrypoint) {
  await main();
}
