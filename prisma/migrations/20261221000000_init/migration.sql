-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" DATETIME,
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" DATETIME
);

-- CreateTable
CREATE TABLE "Shop" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'FREE',
    "alertEmail" TEXT,
    "alertWebhookUrl" TEXT,
    "alertSettingsJson" TEXT NOT NULL DEFAULT '{}',
    "installedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uninstalledAt" DATETIME,
    "lastSnapshotAt" DATETIME,
    "lastMenuPollAt" DATETIME
);

-- CreateTable
CREATE TABLE "Snapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "label" TEXT,
    "summaryJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ResourceVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "handle" TEXT,
    "title" TEXT,
    "contentHash" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResourceVersion_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "Snapshot" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChangeEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "title" TEXT,
    "changeType" TEXT NOT NULL,
    "diffJson" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "alertSentAt" DATETIME,
    "snapshotId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "RestoreLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "title" TEXT,
    "snapshotId" TEXT NOT NULL,
    "preRestoreId" TEXT,
    "status" TEXT NOT NULL,
    "detailJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PendingWebhook" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "processAfter" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Shop_shopDomain_key" ON "Shop"("shopDomain");

-- CreateIndex
CREATE INDEX "Snapshot_shopDomain_createdAt_idx" ON "Snapshot"("shopDomain", "createdAt");

-- CreateIndex
CREATE INDEX "ResourceVersion_shopDomain_resourceType_shopifyId_idx" ON "ResourceVersion"("shopDomain", "resourceType", "shopifyId");

-- CreateIndex
CREATE INDEX "ResourceVersion_shopDomain_contentHash_idx" ON "ResourceVersion"("shopDomain", "contentHash");

-- CreateIndex
CREATE INDEX "ResourceVersion_snapshotId_idx" ON "ResourceVersion"("snapshotId");

-- CreateIndex
CREATE INDEX "ChangeEvent_shopDomain_createdAt_idx" ON "ChangeEvent"("shopDomain", "createdAt");

-- CreateIndex
CREATE INDEX "RestoreLog_shopDomain_createdAt_idx" ON "RestoreLog"("shopDomain", "createdAt");

-- CreateIndex
CREATE INDEX "PendingWebhook_processAfter_idx" ON "PendingWebhook"("processAfter");

-- CreateIndex
CREATE UNIQUE INDEX "PendingWebhook_shopDomain_resourceType_shopifyId_key" ON "PendingWebhook"("shopDomain", "resourceType", "shopifyId");

