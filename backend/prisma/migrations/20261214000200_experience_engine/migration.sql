BEGIN;

SET LOCAL search_path TO public;

-- CreateEnum
CREATE TYPE "ExperienceType" AS ENUM ('SPONTANEOUS', 'PLANNED', 'ORGANIZED');

-- CreateEnum
CREATE TYPE "ExperienceStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "JoiningMethod" AS ENUM ('INSTANT', 'APPROVAL_REQUIRED');

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "description" VARCHAR(240),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Experience" (
    "id" UUID NOT NULL,
    "hostId" UUID NOT NULL,
    "categoryId" UUID,
    "locationId" UUID,
    "slug" VARCHAR(140) NOT NULL,
    "title" VARCHAR(120),
    "description" VARCHAR(2000),
    "type" "ExperienceType" NOT NULL DEFAULT 'PLANNED',
    "status" "ExperienceStatus" NOT NULL DEFAULT 'DRAFT',
    "meetingPoint" VARCHAR(200),
    "destination" VARCHAR(200),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "maxCapacity" INTEGER,
    "joiningMethod" "JoiningMethod" NOT NULL DEFAULT 'INSTANT',
    "requirements" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "publishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Experience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExperienceMedia" (
    "id" UUID NOT NULL,
    "experienceId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" VARCHAR(64) NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExperienceMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Category_isActive_displayOrder_idx" ON "Category"("isActive", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Experience_slug_key" ON "Experience"("slug");

-- CreateIndex
CREATE INDEX "Experience_status_startsAt_idx" ON "Experience"("status", "startsAt");

-- CreateIndex
CREATE INDEX "Experience_status_locationId_startsAt_idx" ON "Experience"("status", "locationId", "startsAt");

-- CreateIndex
CREATE INDEX "Experience_status_categoryId_startsAt_idx" ON "Experience"("status", "categoryId", "startsAt");

-- CreateIndex
CREATE INDEX "Experience_hostId_status_updatedAt_idx" ON "Experience"("hostId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "Experience_status_publishedAt_idx" ON "Experience"("status", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExperienceMedia_experienceId_key" ON "ExperienceMedia"("experienceId");

-- CreateIndex
CREATE UNIQUE INDEX "ExperienceMedia_storageKey_key" ON "ExperienceMedia"("storageKey");

-- AddForeignKey
ALTER TABLE "Experience" ADD CONSTRAINT "Experience_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experience" ADD CONSTRAINT "Experience_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experience" ADD CONSTRAINT "Experience_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExperienceMedia" ADD CONSTRAINT "ExperienceMedia_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity Checks
ALTER TABLE "Experience" ADD CONSTRAINT "Experience_schedule_valid" CHECK (
    "startsAt" IS NULL OR "endsAt" IS NULL OR "endsAt" > "startsAt"
);

ALTER TABLE "Experience" ADD CONSTRAINT "Experience_capacity_valid" CHECK (
    "maxCapacity" IS NULL OR ("maxCapacity" >= 1 AND "maxCapacity" <= 500)
);

ALTER TABLE "Experience" ADD CONSTRAINT "Experience_coordinates_valid" CHECK (
    ("latitude" IS NULL AND "longitude" IS NULL) OR
    ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
);

ALTER TABLE "Experience" ADD CONSTRAINT "Experience_published_required" CHECK (
    "status" = 'DRAFT' OR (
        "title" IS NOT NULL AND char_length(btrim("title")) >= 3 AND
        "description" IS NOT NULL AND char_length(btrim("description")) >= 10 AND
        "categoryId" IS NOT NULL AND
        "locationId" IS NOT NULL AND
        "meetingPoint" IS NOT NULL AND char_length(btrim("meetingPoint")) >= 3 AND
        "startsAt" IS NOT NULL AND
        "endsAt" IS NOT NULL AND
        "maxCapacity" IS NOT NULL
    )
);

ALTER TABLE "ExperienceMedia" ADD CONSTRAINT "ExperienceMedia_fileSize_valid" CHECK (
    "fileSize" > 0 AND "fileSize" <= 5242880
);

ALTER TABLE "ExperienceMedia" ADD CONSTRAINT "ExperienceMedia_mimeType_valid" CHECK (
    "mimeType" IN ('image/jpeg', 'image/png', 'image/webp')
);

COMMIT;
