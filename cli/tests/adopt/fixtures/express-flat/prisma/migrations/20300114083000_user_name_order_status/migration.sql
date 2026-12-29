-- AlterTable
ALTER TABLE "User" ADD COLUMN "name" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'open';
