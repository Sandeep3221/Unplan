BEGIN;

SET LOCAL search_path TO public;

-- CreateEnum
CREATE TYPE "ParticipationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'WITHDRAWN', 'REMOVED');

-- CreateTable
CREATE TABLE "ExperienceParticipant" (
    "id" UUID NOT NULL,
    "experienceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "ParticipationStatus" NOT NULL,
    "message" VARCHAR(300),
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMPTZ(3),
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExperienceParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedExperience" (
    "userId" UUID NOT NULL,
    "experienceId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedExperience_pkey" PRIMARY KEY ("userId","experienceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExperienceParticipant_experienceId_userId_key" ON "ExperienceParticipant"("experienceId", "userId");

-- CreateIndex
CREATE INDEX "ExperienceParticipant_experienceId_status_requestedAt_idx" ON "ExperienceParticipant"("experienceId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "ExperienceParticipant_userId_status_updatedAt_idx" ON "ExperienceParticipant"("userId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "SavedExperience_userId_createdAt_idx" ON "SavedExperience"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SavedExperience_experienceId_idx" ON "SavedExperience"("experienceId");

-- AddForeignKey
ALTER TABLE "ExperienceParticipant" ADD CONSTRAINT "ExperienceParticipant_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExperienceParticipant" ADD CONSTRAINT "ExperienceParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedExperience" ADD CONSTRAINT "SavedExperience_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedExperience" ADD CONSTRAINT "SavedExperience_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
