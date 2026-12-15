import type { RequestHandler, Response } from "express";
import type { Prisma, PrismaClient, Role } from "../../generated/prisma/client.ts";
import { sendError } from "../../lib/api-response.ts";
import { AppError } from "../../lib/http-error.ts";
import { syncIdentity } from "../users/users.service.ts";
import { authenticate } from "./neon.ts";

export type AdminPermission =
  | "reports:read"
  | "reports:manage"
  | "moderation:content"
  | "moderation:temp_restrict"
  | "users:read"
  | "users:suspend"
  | "users:reactivate"
  | "appeals:read"
  | "appeals:resolve"
  | "analytics:read"
  | "catalog:manage"
  | "audit:read"
  | "roles:manage";

export const ROLE_RANK: Record<Role, number> = {
  USER: 0,
  MODERATOR: 1,
  ADMIN: 2,
  SUPER_ADMIN: 3,
};

export const PERMISSION_MIN_ROLE: Record<AdminPermission, Role> = {
  "reports:read": "MODERATOR",
  "reports:manage": "MODERATOR",
  "moderation:content": "MODERATOR",
  "moderation:temp_restrict": "MODERATOR",
  "users:read": "ADMIN",
  "users:suspend": "ADMIN",
  "users:reactivate": "ADMIN",
  "appeals:read": "ADMIN",
  "appeals:resolve": "ADMIN",
  "analytics:read": "ADMIN",
  "catalog:manage": "ADMIN",
  "audit:read": "ADMIN",
  "roles:manage": "SUPER_ADMIN",
};

export function hasPlatformPermission(role: Role, permission: AdminPermission): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[PERMISSION_MIN_ROLE[permission]];
}

export function requirePlatformRole(
  db: PrismaClient | undefined,
  authUrl: string | undefined,
  permission: AdminPermission
): RequestHandler[] {
  const verifyJwt = authenticate(authUrl);
  const authorizeStaff: RequestHandler = async (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!db) {
      sendError(res, 503, "DATABASE_UNAVAILABLE", "Database is unavailable.");
      return;
    }

    const synced = await syncIdentity(db, res.locals.identity);
    const current = await db.user.findUnique({
      where: { id: synced.id },
      select: { id: true, role: true, status: true },
    });

    if (!current || current.status !== "ACTIVE") {
      sendError(res, 403, "ACCOUNT_INACTIVE", "Account is inactive.");
      return;
    }

    if (!hasPlatformPermission(current.role, permission)) {
      sendError(res, 403, "FORBIDDEN", "Insufficient platform permissions.");
      return;
    }

    res.locals.userId = current.id;
    res.locals.platformRole = current.role;
    next();
  };

  return [verifyJwt, authorizeStaff];
}

export function assertCanActOnUser(
  actor: { id: string; role: Role },
  target: { id: string; role: Role }
): void {
  if (actor.id === target.id) {
    throw new AppError(403, "SELF_MODERATION_FORBIDDEN", "Staff cannot modify their own account privileges or status.");
  }

  if (actor.role === "SUPER_ADMIN") {
    return;
  }

  if (ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) {
    throw new AppError(403, "INSUFFICIENT_ROLE_HIERARCHY", "Cannot modify an equal or higher-privileged account.");
  }
}

export async function lockPlatformAccounts(tx: Prisma.TransactionClient) {
  // Protect the invariant across different target accounts and the bootstrap CLI.
  await tx.$executeRaw `SELECT pg_advisory_xact_lock(9107, 1)`;
}

export async function checkStaffActor(tx: Prisma.TransactionClient, actor: { id: string; role: Role }) {
  const current = await tx.user.findUnique({
    where: { id: actor.id }, select: { status: true, role: true },
  });
  if (current?.status !== "ACTIVE" || current.role !== actor.role) {
    throw new AppError(403, "FORBIDDEN", "Your staff permissions changed.");
  }
}

export async function protectLastSuperAdmin(tx: Prisma.TransactionClient, user: { status: string; role: Role }) {
  if (user.role !== "SUPER_ADMIN" || user.status !== "ACTIVE") return;
  const active = await tx.user.count({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
  if (active <= 1) {
    throw new AppError(409, "LAST_SUPER_ADMIN", "Cannot remove the final active SUPER_ADMIN.");
  }
}

export function getRequestId(res: Response): string | undefined {
  const header = res.getHeader("X-Request-Id");
  return typeof header === "string" && header.trim() ? header.trim() : undefined;
}

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function recordAdminAuditLog(
  db: DbClient,
  input: {
    actorId: string;
    action: string;
    targetType: string;
    targetRef: string;
    metadata?: Prisma.InputJsonValue;
    requestId?: string;
  }
): Promise<void> {
  await db.adminAuditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetRef: input.targetRef,
      metadata: input.metadata,
      requestId: input.requestId,
    },
  });
}
