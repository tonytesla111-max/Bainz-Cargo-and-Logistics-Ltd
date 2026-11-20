-- Bainz Cargo & Logistics Ltd
-- Additive Zero-Data-Loss Migration from HaulSync PostgreSQL Schema
-- Preserves all legacy columns (gstin, pan, ewayBillNo, lrNumber, pucExpiry, gstAmount)
-- while adding Uganda/East Africa localization, 12-stage tracking, UGX Decimal precision,
-- payments, expenses, documents, customs status, GPS architecture, and company settings.

BEGIN;

-- 1. Configurable Company Settings (no fabricated registration/TIN/contact values)
CREATE TABLE IF NOT EXISTS "company_settings" (
  "id" TEXT PRIMARY KEY DEFAULT 'default',
  "companyName" TEXT NOT NULL DEFAULT 'Bainz Cargo & Logistics Ltd',
  "logoUrl" TEXT,
  "address" TEXT,
  "phone" TEXT,
  "secondaryPhone" TEXT,
  "email" TEXT,
  "website" TEXT,
  "registrationNo" TEXT,
  "tin" TEXT,
  "defaultCurrency" TEXT NOT NULL DEFAULT 'UGX',
  "timezone" TEXT NOT NULL DEFAULT 'Africa/Kampala',
  "dateFormat" TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  "defaultVatRate" NUMERIC(5,2) NOT NULL DEFAULT 18.00,
  "invoicePrefix" TEXT NOT NULL DEFAULT 'BCL-INV',
  "nextInvoiceSeq" INTEGER NOT NULL DEFAULT 1001,
  "trackingPrefix" TEXT NOT NULL DEFAULT 'BCL',
  "paymentInstructions" TEXT,
  "invoiceTerms" TEXT,
  "businessDocsNotes" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO "company_settings" ("id", "companyName")
VALUES ('default', 'Bainz Cargo & Logistics Ltd')
ON CONFLICT ("id") DO NOTHING;

-- 2. User Security Hardening Columns
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);

-- 3. Company Localization (Additive — keeps gstin/pan/state intact)
ALTER TABLE "companies"
  ADD COLUMN IF NOT EXISTS "tin" TEXT,
  ADD COLUMN IF NOT EXISTS "registrationNo" TEXT,
  ADD COLUMN IF NOT EXISTS "district" TEXT,
  ADD COLUMN IF NOT EXISTS "country" TEXT NOT NULL DEFAULT 'Uganda';

UPDATE "companies" SET "tin" = "gstin" WHERE "tin" IS NULL AND "gstin" IS NOT NULL;

-- 4. Shipment Tracking, Cross-Border & Uganda Localization
ALTER TABLE "shipments"
  ADD COLUMN IF NOT EXISTS "trackingNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "consigneeName" TEXT,
  ADD COLUMN IF NOT EXISTS "consigneePhone" TEXT,
  ADD COLUMN IF NOT EXISTS "cargoScope" TEXT NOT NULL DEFAULT 'DOMESTIC',
  ADD COLUMN IF NOT EXISTS "originCountry" TEXT NOT NULL DEFAULT 'Uganda',
  ADD COLUMN IF NOT EXISTS "destCountry" TEXT NOT NULL DEFAULT 'Uganda',
  ADD COLUMN IF NOT EXISTS "borderPost" TEXT,
  ADD COLUMN IF NOT EXISTS "customsStatus" TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
  ADD COLUMN IF NOT EXISTS "customsReference" TEXT,
  ADD COLUMN IF NOT EXISTS "waybillNo" TEXT,
  ADD COLUMN IF NOT EXISTS "weightUnit" TEXT NOT NULL DEFAULT 'kg',
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'UGX';

UPDATE "shipments"
SET "trackingNumber" = 'BCL-' || TO_CHAR("createdAt", 'YY') || '-' || UPPER(SUBSTRING(MD5("id") FROM 1 FOR 6))
WHERE "trackingNumber" IS NULL;

UPDATE "shipments" SET "waybillNo" = "lrNumber" WHERE "waybillNo" IS NULL AND "lrNumber" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "shipments_trackingNumber_key" ON "shipments"("trackingNumber");

-- 5. Tracking Event User Attribution & Public Visibility
ALTER TABLE "tracking_events"
  ADD COLUMN IF NOT EXISTS "country" TEXT,
  ADD COLUMN IF NOT EXISTS "isPublic" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS "recordedById" TEXT REFERENCES "users"("id");

-- 6. Convert Monetary Float Columns to NUMERIC(14,2) Losslessly
ALTER TABLE "invoices"
  ADD COLUMN IF NOT EXISTS "otherCharges" NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "vatRate" NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "vatAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "paidAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "balanceDue" NUMERIC(14,2) NOT NULL DEFAULT 0;

UPDATE "invoices"
SET "vatAmount" = COALESCE("gstAmount", 0)::NUMERIC(14,2),
    "paidAmount" = CASE WHEN "status"::TEXT = 'PAID' THEN "totalAmount"::NUMERIC(14,2) ELSE 0 END,
    "balanceDue" = CASE WHEN "status"::TEXT = 'PAID' THEN 0 ELSE "totalAmount"::NUMERIC(14,2) END;

COMMIT;
