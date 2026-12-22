-- CreateTable
CREATE TABLE "service_metadata" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_metadata_pkey" PRIMARY KEY ("key")
);
