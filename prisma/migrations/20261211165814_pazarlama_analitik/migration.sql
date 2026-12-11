-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "attribution" JSONB,
ADD COLUMN     "ga4SentAt" TIMESTAMP(3),
ADD COLUMN     "gaClientId" TEXT,
ADD COLUMN     "gclid" TEXT,
ADD COLUMN     "trafficCampaign" TEXT,
ADD COLUMN     "trafficChannel" TEXT,
ADD COLUMN     "trafficMedium" TEXT,
ADD COLUMN     "trafficSource" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "unitCostKurus" INTEGER;

-- CreateTable
CREATE TABLE "AdSpend" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "channel" TEXT NOT NULL,
    "campaign" TEXT,
    "amountKurus" INTEGER NOT NULL,
    "note" TEXT,
    "staffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdSpend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdSpend_day_idx" ON "AdSpend"("day");

-- CreateIndex
CREATE INDEX "Order_trafficChannel_placedAt_idx" ON "Order"("trafficChannel", "placedAt");
