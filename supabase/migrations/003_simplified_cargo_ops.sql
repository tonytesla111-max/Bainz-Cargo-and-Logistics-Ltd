-- Bainz Cargo & Logistics Ltd — Simplified Cargo Operations Additive Migration
-- Safe, idempotent ALTER TABLE statements matching server/db.ts additive columns

ALTER TABLE customers ADD COLUMN IF NOT EXISTS "customerCode" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_code_pg ON customers("customerCode") WHERE "customerCode" IS NOT NULL;

ALTER TABLE shipments ADD COLUMN IF NOT EXISTS "packagingInfo" TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS "specialInstructions" TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS "additionalCharges" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS "transporterId" TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS "vehicleReg" TEXT;

ALTER TABLE tracking_events ADD COLUMN IF NOT EXISTS "previousStatus" TEXT;

ALTER TABLE delivery_confirmations ADD COLUMN IF NOT EXISTS "deliveryLocation" TEXT;

ALTER TABLE drivers ADD COLUMN IF NOT EXISTS "vehicleId" TEXT;
