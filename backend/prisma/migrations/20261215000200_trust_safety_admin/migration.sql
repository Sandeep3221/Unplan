ALTER TYPE "public"."Role" ADD VALUE IF NOT EXISTS 'MODERATOR';
ALTER TYPE "public"."Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';

ALTER TYPE "public"."NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_RESTRICTED';
ALTER TYPE "public"."NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_REACTIVATED';
ALTER TYPE "public"."NotificationType" ADD VALUE IF NOT EXISTS 'CONTENT_MODERATED';
ALTER TYPE "public"."NotificationType" ADD VALUE IF NOT EXISTS 'APPEAL_UPDATED';

CREATE TYPE "public"."ContentModerationStatus" AS ENUM ('VISIBLE', 'HIDDEN');
CREATE TYPE "public"."ReportTargetType" AS ENUM ('USER', 'EXPERIENCE', 'COMMUNITY', 'COMMUNITY_POST', 'COMMUNITY_COMMENT', 'MESSAGE');
CREATE TYPE "public"."ReportReason" AS ENUM ('HARASSMENT', 'SPAM', 'FRAUD', 'UNSAFE_BEHAVIOR', 'INAPPROPRIATE_CONTENT', 'IMPERSONATION', 'PRIVACY_VIOLATION', 'OTHER');
CREATE TYPE "public"."ReportStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED');
CREATE TYPE "public"."ReportPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');
CREATE TYPE "public"."RestrictionType" AS ENUM ('FULL_SUSPENSION', 'MESSAGING_RESTRICTION', 'HOSTING_RESTRICTION', 'COMMUNITY_RESTRICTION');
CREATE TYPE "public"."ModerationActionType" AS ENUM ('HIDE_CONTENT', 'RESTORE_CONTENT', 'RESTRICT_ACCOUNT', 'SUSPEND_ACCOUNT', 'REACTIVATE_ACCOUNT', 'DISMISS_REPORT');
CREATE TYPE "public"."AppealStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'INFO_REQUESTED');

ALTER TABLE "public"."Location"
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "public"."Experience"
ADD COLUMN "moderationStatus" "public"."ContentModerationStatus" NOT NULL DEFAULT 'VISIBLE',
ADD COLUMN "moderatedAt" TIMESTAMPTZ(3),
ADD COLUMN "moderationReason" VARCHAR(300);

ALTER TABLE "public"."Community"
ADD COLUMN "moderationStatus" "public"."ContentModerationStatus" NOT NULL DEFAULT 'VISIBLE',
ADD COLUMN "moderatedAt" TIMESTAMPTZ(3),
ADD COLUMN "moderationReason" VARCHAR(300);

ALTER TABLE "public"."CommunityPost"
ADD COLUMN "moderationStatus" "public"."ContentModerationStatus" NOT NULL DEFAULT 'VISIBLE',
ADD COLUMN "moderatedAt" TIMESTAMPTZ(3),
ADD COLUMN "moderationReason" VARCHAR(300);

ALTER TABLE "public"."CommunityPostComment"
ADD COLUMN "moderationStatus" "public"."ContentModerationStatus" NOT NULL DEFAULT 'VISIBLE',
ADD COLUMN "moderatedAt" TIMESTAMPTZ(3),
ADD COLUMN "moderationReason" VARCHAR(300);

ALTER TABLE "public"."Message"
ADD COLUMN "moderatedAt" TIMESTAMPTZ(3),
ADD COLUMN "moderationReason" VARCHAR(300);

CREATE TABLE "public"."Report" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reporterId" UUID NOT NULL,
    "targetType" "public"."ReportTargetType" NOT NULL,
    "targetRef" VARCHAR(80) NOT NULL,
    "targetUserId" UUID,
    "targetExperienceId" UUID,
    "targetCommunityId" UUID,
    "targetPostId" UUID,
    "targetCommentId" UUID,
    "targetMessageId" UUID,
    "reason" "public"."ReportReason" NOT NULL,
    "explanation" VARCHAR(1000),
    "evidenceSnapshot" JSONB,
    "evidenceExpiresAt" TIMESTAMPTZ(3),
    "status" "public"."ReportStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "public"."ReportPriority" NOT NULL DEFAULT 'MEDIUM',
    "assignedModeratorId" UUID,
    "internalNotes" VARCHAR(2000),
    "resolutionNote" VARCHAR(500),
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."ModerationAction" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actorId" UUID NOT NULL,
    "targetType" "public"."ReportTargetType" NOT NULL,
    "targetRef" VARCHAR(80) NOT NULL,
    "targetUserId" UUID,
    "actionType" "public"."ModerationActionType" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "internalNote" VARCHAR(1000),
    "previousState" JSONB,
    "resultingState" JSONB,
    "restrictionExpiresAt" TIMESTAMPTZ(3),
    "reportId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModerationAction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."AccountRestriction" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "type" "public"."RestrictionType" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "issuedById" UUID NOT NULL,
    "effectiveAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" UUID,
    "revocationReason" VARCHAR(500),
    "moderationActionId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AccountRestriction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."ModerationAppeal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "appellantId" UUID NOT NULL,
    "moderationActionId" UUID NOT NULL,
    "restrictionId" UUID,
    "explanation" VARCHAR(1500) NOT NULL,
    "additionalInfo" VARCHAR(1500),
    "status" "public"."AppealStatus" NOT NULL DEFAULT 'OPEN',
    "assignedReviewerId" UUID,
    "resolutionNote" VARCHAR(1000),
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ModerationAppeal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."AdminAuditLog" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actorId" UUID NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "targetType" VARCHAR(60) NOT NULL,
    "targetRef" VARCHAR(120) NOT NULL,
    "metadata" JSONB,
    "requestId" VARCHAR(120),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "User_role_status_idx" ON "public"."User"("role", "status");
CREATE INDEX "Location_isActive_name_idx" ON "public"."Location"("isActive", "name");
CREATE INDEX "Experience_moderationStatus_status_startsAt_idx" ON "public"."Experience"("moderationStatus", "status", "startsAt");
CREATE INDEX "Community_moderationStatus_status_idx" ON "public"."Community"("moderationStatus", "status");
CREATE INDEX "CommunityPost_communityId_moderationStatus_createdAt_idx" ON "public"."CommunityPost"("communityId", "moderationStatus", "createdAt");
CREATE INDEX "CommunityPostComment_postId_moderationStatus_createdAt_idx" ON "public"."CommunityPostComment"("postId", "moderationStatus", "createdAt");

CREATE INDEX "Report_status_priority_createdAt_idx" ON "public"."Report"("status", "priority", "createdAt");
CREATE INDEX "Report_assignedModeratorId_status_createdAt_idx" ON "public"."Report"("assignedModeratorId", "status", "createdAt");
CREATE INDEX "Report_targetType_targetRef_createdAt_idx" ON "public"."Report"("targetType", "targetRef", "createdAt");
CREATE INDEX "Report_reporterId_createdAt_idx" ON "public"."Report"("reporterId", "createdAt");
CREATE INDEX "Report_evidenceExpiresAt_idx" ON "public"."Report"("evidenceExpiresAt");
CREATE UNIQUE INDEX "Report_open_reporter_target_key" ON "public"."Report"("reporterId", "targetType", "targetRef") WHERE "status" IN ('OPEN', 'IN_REVIEW');

CREATE INDEX "ModerationAction_targetType_targetRef_createdAt_idx" ON "public"."ModerationAction"("targetType", "targetRef", "createdAt");
CREATE INDEX "ModerationAction_targetUserId_createdAt_idx" ON "public"."ModerationAction"("targetUserId", "createdAt");
CREATE INDEX "ModerationAction_actorId_createdAt_idx" ON "public"."ModerationAction"("actorId", "createdAt");
CREATE INDEX "ModerationAction_reportId_idx" ON "public"."ModerationAction"("reportId");

CREATE INDEX "AccountRestriction_userId_type_revokedAt_expiresAt_idx" ON "public"."AccountRestriction"("userId", "type", "revokedAt", "expiresAt");
CREATE INDEX "AccountRestriction_userId_createdAt_idx" ON "public"."AccountRestriction"("userId", "createdAt");

CREATE INDEX "ModerationAppeal_status_createdAt_idx" ON "public"."ModerationAppeal"("status", "createdAt");
CREATE INDEX "ModerationAppeal_appellantId_createdAt_idx" ON "public"."ModerationAppeal"("appellantId", "createdAt");
CREATE INDEX "ModerationAppeal_moderationActionId_idx" ON "public"."ModerationAppeal"("moderationActionId");
CREATE UNIQUE INDEX "ModerationAppeal_open_appellant_action_key" ON "public"."ModerationAppeal"("appellantId", "moderationActionId") WHERE "status" IN ('OPEN', 'IN_REVIEW', 'INFO_REQUESTED');

CREATE INDEX "AdminAuditLog_actorId_createdAt_idx" ON "public"."AdminAuditLog"("actorId", "createdAt");
CREATE INDEX "AdminAuditLog_action_createdAt_idx" ON "public"."AdminAuditLog"("action", "createdAt");
CREATE INDEX "AdminAuditLog_targetType_targetRef_createdAt_idx" ON "public"."AdminAuditLog"("targetType", "targetRef", "createdAt");
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "public"."AdminAuditLog"("createdAt");

ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_targetExperienceId_fkey" FOREIGN KEY ("targetExperienceId") REFERENCES "public"."Experience"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_targetCommunityId_fkey" FOREIGN KEY ("targetCommunityId") REFERENCES "public"."Community"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_targetPostId_fkey" FOREIGN KEY ("targetPostId") REFERENCES "public"."CommunityPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_targetCommentId_fkey" FOREIGN KEY ("targetCommentId") REFERENCES "public"."CommunityPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_targetMessageId_fkey" FOREIGN KEY ("targetMessageId") REFERENCES "public"."Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_assignedModeratorId_fkey" FOREIGN KEY ("assignedModeratorId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Report" ADD CONSTRAINT "Report_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."ModerationAction" ADD CONSTRAINT "ModerationAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."ModerationAction" ADD CONSTRAINT "ModerationAction_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."ModerationAction" ADD CONSTRAINT "ModerationAction_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "public"."Report"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."AccountRestriction" ADD CONSTRAINT "AccountRestriction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."AccountRestriction" ADD CONSTRAINT "AccountRestriction_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."AccountRestriction" ADD CONSTRAINT "AccountRestriction_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."AccountRestriction" ADD CONSTRAINT "AccountRestriction_moderationActionId_fkey" FOREIGN KEY ("moderationActionId") REFERENCES "public"."ModerationAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."ModerationAppeal" ADD CONSTRAINT "ModerationAppeal_appellantId_fkey" FOREIGN KEY ("appellantId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."ModerationAppeal" ADD CONSTRAINT "ModerationAppeal_moderationActionId_fkey" FOREIGN KEY ("moderationActionId") REFERENCES "public"."ModerationAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."ModerationAppeal" ADD CONSTRAINT "ModerationAppeal_restrictionId_fkey" FOREIGN KEY ("restrictionId") REFERENCES "public"."AccountRestriction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."ModerationAppeal" ADD CONSTRAINT "ModerationAppeal_assignedReviewerId_fkey" FOREIGN KEY ("assignedReviewerId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."ModerationAppeal" ADD CONSTRAINT "ModerationAppeal_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
