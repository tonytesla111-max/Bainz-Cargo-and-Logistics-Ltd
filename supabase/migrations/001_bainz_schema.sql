-- Bainz Cargo & Logistics Ltd — Full Supabase PostgreSQL Schema & Reference Seeds
-- Compatible with Supabase Auth, PostgREST API, and Prisma PostgreSQL
-- Run in Supabase Dashboard -> SQL Editor (Part 1 of 2)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── 0. SCHEMA METADATA & COMPANY SETTINGS ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.schema_meta (
  "key" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.company_settings (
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
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 1. ROLES & ACCESS CONTROL ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.roles (
  "code" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "permissionsJson" JSONB NOT NULL DEFAULT '[]'::jsonb
);

-- ── 2. CUSTOMERS ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customers (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "companyName" TEXT NOT NULL,
  "contactPerson" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "tin" TEXT,
  "registrationNo" TEXT,
  "address" TEXT,
  "city" TEXT,
  "country" TEXT NOT NULL DEFAULT 'Uganda',
  "billingCurrency" TEXT NOT NULL DEFAULT 'UGX',
  "paymentTermsDays" INTEGER NOT NULL DEFAULT 14,
  "notes" TEXT,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3. INDEPENDENT TRANSPORTERS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.transporters (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "businessName" TEXT NOT NULL,
  "contactPerson" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "country" TEXT NOT NULL DEFAULT 'Uganda',
  "operatingRegions" TEXT,
  "availableRoutes" TEXT,
  "transportServices" TEXT,
  "vehicleTypes" TEXT,
  "pricingNotes" TEXT,
  "bankName" TEXT,
  "bankAccountName" TEXT,
  "bankAccountNo" TEXT,
  "mobileMoneyNumber" TEXT,
  "mobileMoneyProvider" TEXT,
  "tin" TEXT,
  "registrationNo" TEXT,
  "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
  "verifiedAt" TIMESTAMPTZ,
  "verifiedById" TEXT,
  "verificationNotes" TEXT,
  "rating" NUMERIC(4,2) NOT NULL DEFAULT 0,
  "completedJobsCount" INTEGER NOT NULL DEFAULT 0,
  "onTimeJobsCount" INTEGER NOT NULL DEFAULT 0,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 4. TRANSPORTER COMPLIANCE DOCUMENTS ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.transporter_documents (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id") ON DELETE CASCADE,
  "docType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "documentNumber" TEXT,
  "fileName" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "storageBucket" TEXT DEFAULT 'transporter-documents',
  "storagePath" TEXT,
  "expiryDate" TEXT,
  "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "verifiedById" TEXT,
  "notes" TEXT,
  "uploadedById" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 5. CLEARING AGENTS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.clearing_agents (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "companyName" TEXT NOT NULL,
  "contactPerson" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "country" TEXT NOT NULL DEFAULT 'Uganda',
  "borderPosts" TEXT,
  "portsAirports" TEXT,
  "licenceNumber" TEXT,
  "licenceExpiry" TEXT,
  "bankPaymentDetails" TEXT,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 6. VEHICLES & DRIVERS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.vehicles (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id") ON DELETE CASCADE,
  "registrationNo" TEXT NOT NULL UNIQUE,
  "type" TEXT NOT NULL,
  "capacityTonnes" NUMERIC(10,2) NOT NULL,
  "bodyType" TEXT,
  "make" TEXT,
  "model" TEXT,
  "year" INTEGER,
  "insuranceExpiry" TEXT,
  "fitnessExpiry" TEXT,
  "comesaPermitExpiry" TEXT,
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.drivers (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL UNIQUE,
  "licenseNo" TEXT NOT NULL UNIQUE,
  "licenseClass" TEXT,
  "licenseExpiry" TEXT,
  "nationalIdOrPassport" TEXT,
  "country" TEXT NOT NULL DEFAULT 'Uganda',
  "emergencyContact" TEXT,
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 7. PLATFORM USERS (Linked to auth.users via supabaseUserId / email) ──────
CREATE TABLE IF NOT EXISTS public.users (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "supabaseUserId" UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "password" TEXT NOT NULL DEFAULT '!supabase-oauth',
  "role" TEXT NOT NULL REFERENCES public.roles("code"),
  "phone" TEXT,
  "avatarUrl" TEXT,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "mustChangePassword" INTEGER NOT NULL DEFAULT 0,
  "tokenVersion" INTEGER NOT NULL DEFAULT 0,
  "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" TIMESTAMPTZ,
  "customerId" TEXT REFERENCES public.customers("id") ON DELETE SET NULL,
  "transporterId" TEXT REFERENCES public.transporters("id") ON DELETE SET NULL,
  "driverId" TEXT REFERENCES public.drivers("id") ON DELETE SET NULL,
  "clearingAgentId" TEXT REFERENCES public.clearing_agents("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 8. REFERENCE CATALOGS: ROUTES, GOODS TYPES, RATES ────────────────────────
CREATE TABLE IF NOT EXISTS public.routes (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "name" TEXT NOT NULL,
  "originCity" TEXT NOT NULL,
  "originCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "originPortAirport" TEXT,
  "transitCountries" TEXT,
  "borderPosts" TEXT,
  "destCity" TEXT NOT NULL,
  "destCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "destPortAirport" TEXT,
  "defaultMode" TEXT NOT NULL DEFAULT 'ROAD',
  "distanceKm" NUMERIC(10,2),
  "estimatedDays" INTEGER,
  "isCrossBorder" INTEGER NOT NULL DEFAULT 0,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.goods_types (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "name" TEXT NOT NULL UNIQUE,
  "description" TEXT,
  "isHazardous" INTEGER NOT NULL DEFAULT 0,
  "isPerishable" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.freight_rates (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "routeId" TEXT NOT NULL REFERENCES public.routes("id") ON DELETE CASCADE,
  "transportMode" TEXT NOT NULL DEFAULT 'ROAD',
  "vehicleType" TEXT,
  "pricingModel" TEXT NOT NULL DEFAULT 'FLAT',
  "rateAmount" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "notes" TEXT,
  "isActive" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 9. QUOTATIONS & SHIPMENTS ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_quotations (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "quoteNumber" TEXT NOT NULL UNIQUE,
  "customerId" TEXT NOT NULL REFERENCES public.customers("id"),
  "routeId" TEXT REFERENCES public.routes("id") ON DELETE SET NULL,
  "shipmentMode" TEXT NOT NULL DEFAULT 'ROAD',
  "cargoScope" TEXT NOT NULL DEFAULT 'CROSS_BORDER',
  "originCity" TEXT NOT NULL,
  "originCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "originPortAirport" TEXT,
  "destCity" TEXT NOT NULL,
  "destCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "destPortAirport" TEXT,
  "deliveryAddress" TEXT,
  "cargoDescription" TEXT,
  "weightKg" NUMERIC(12,2),
  "volumeCbm" NUMERIC(12,3),
  "freightAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "customsHandling" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "handlingStorage" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "otherCharges" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "vatRate" NUMERIC(5,2) NOT NULL DEFAULT 0,
  "vatAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "totalAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "validUntil" TEXT,
  "notes" TEXT,
  "requestedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shipments (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentNumber" TEXT NOT NULL UNIQUE,
  "trackingNumber" TEXT NOT NULL UNIQUE,
  "customerId" TEXT NOT NULL REFERENCES public.customers("id"),
  "customerQuotationId" TEXT REFERENCES public.customer_quotations("id") ON DELETE SET NULL,
  "routeId" TEXT REFERENCES public.routes("id") ON DELETE SET NULL,
  "goodsTypeId" TEXT REFERENCES public.goods_types("id") ON DELETE SET NULL,
  "shipmentMode" TEXT NOT NULL DEFAULT 'ROAD',
  "cargoScope" TEXT NOT NULL DEFAULT 'CROSS_BORDER',
  "cargoDescription" TEXT,
  "originCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "originCity" TEXT NOT NULL,
  "originPortAirport" TEXT,
  "transitCountries" TEXT,
  "borderPost" TEXT,
  "destCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "destCity" TEXT NOT NULL,
  "destPortAirport" TEXT,
  "deliveryAddress" TEXT,
  "customsClearanceLocation" TEXT,
  "consigneeName" TEXT,
  "consigneePhone" TEXT,
  "waybillOrBlNo" TEXT,
  "weightKg" NUMERIC(12,2),
  "weightUnit" TEXT NOT NULL DEFAULT 'kg',
  "volumeCbm" NUMERIC(12,3),
  "packageCount" INTEGER NOT NULL DEFAULT 1,
  "agreedCustomerRevenue" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedRevenueUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "bookingDate" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "deliveryDeadline" TEXT,
  "actualDelivery" TEXT,
  "status" TEXT NOT NULL DEFAULT 'BOOKING_RECEIVED',
  "manualStatusOverride" INTEGER NOT NULL DEFAULT 0,
  "operationsOfficerId" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "notes" TEXT,
  "createdById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shipment_items (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "description" TEXT NOT NULL,
  "hsCode" TEXT,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "packageType" TEXT,
  "weightKg" NUMERIC(12,2),
  "volumeCbm" NUMERIC(12,3),
  "declaredValue" NUMERIC(14,2),
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "isHazardous" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shipment_legs (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "legSequence" INTEGER NOT NULL,
  "transportMode" TEXT NOT NULL DEFAULT 'ROAD',
  "originLocation" TEXT NOT NULL,
  "originCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "destLocation" TEXT NOT NULL,
  "destCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "transporterId" TEXT REFERENCES public.transporters("id") ON DELETE SET NULL,
  "externalCarrierName" TEXT,
  "vehicleId" TEXT REFERENCES public.vehicles("id") ON DELETE SET NULL,
  "driverId" TEXT REFERENCES public.drivers("id") ON DELETE SET NULL,
  "operationsOfficerId" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "plannedDeparture" TEXT,
  "actualDeparture" TEXT,
  "estimatedArrival" TEXT,
  "actualArrival" TEXT,
  "agreedCost" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedCostUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PLANNED',
  "requiredDocuments" TEXT,
  "gpsSharingConsent" INTEGER NOT NULL DEFAULT 0,
  "instructions" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 10. PROCUREMENT: RFQs, INVITATIONS, BIDS, ASSIGNMENTS ────────────────────
CREATE TABLE IF NOT EXISTS public.rfqs (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rfqNumber" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "shipmentId" TEXT REFERENCES public.shipments("id") ON DELETE SET NULL,
  "shipmentLegId" TEXT REFERENCES public.shipment_legs("id") ON DELETE SET NULL,
  "customerId" TEXT REFERENCES public.customers("id") ON DELETE SET NULL,
  "originLocation" TEXT NOT NULL,
  "originCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "destLocation" TEXT NOT NULL,
  "destCountry" TEXT NOT NULL DEFAULT 'Uganda',
  "transportMode" TEXT NOT NULL DEFAULT 'ROAD',
  "vehicleType" TEXT NOT NULL DEFAULT 'TRAILER',
  "weightKg" NUMERIC(12,2),
  "volumeCbm" NUMERIC(12,3),
  "cargoSummary" TEXT,
  "pickupDate" TEXT NOT NULL,
  "deliveryDeadline" TEXT,
  "targetBudget" NUMERIC(14,2),
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "awardedBidId" TEXT,
  "recommendedBidId" TEXT,
  "approvalNotes" TEXT,
  "approvedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "approvedAt" TEXT,
  "createdById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "expiresAt" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rfq_invitations (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rfqId" TEXT NOT NULL REFERENCES public.rfqs("id") ON DELETE CASCADE,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id") ON DELETE CASCADE,
  "invitedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "status" TEXT NOT NULL DEFAULT 'INVITED',
  UNIQUE("rfqId", "transporterId")
);

CREATE TABLE IF NOT EXISTS public.transporter_bids (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rfqId" TEXT NOT NULL REFERENCES public.rfqs("id") ON DELETE CASCADE,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id"),
  "submittedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "quotedAmount" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "estimatedTransitDays" INTEGER,
  "proposedVehicleType" TEXT,
  "validUntil" TEXT,
  "notes" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transporter_assignments (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "assignmentNumber" TEXT NOT NULL UNIQUE,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "shipmentLegId" TEXT REFERENCES public.shipment_legs("id") ON DELETE SET NULL,
  "rfqId" TEXT REFERENCES public.rfqs("id") ON DELETE SET NULL,
  "bidId" TEXT REFERENCES public.transporter_bids("id") ON DELETE SET NULL,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id"),
  "vehicleId" TEXT REFERENCES public.vehicles("id") ON DELETE SET NULL,
  "driverId" TEXT REFERENCES public.drivers("id") ON DELETE SET NULL,
  "agreedAmount" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "awardMethod" TEXT NOT NULL DEFAULT 'COMPETITIVE_RFQ',
  "approvalRationale" TEXT,
  "approvedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
  "performanceRating" INTEGER,
  "performanceNotes" TEXT,
  "assignedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "completedAt" TIMESTAMPTZ,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 11. CUSTOMS, DOCUMENTS, TRACKING, GPS, DIGITAL POD ───────────────────────
CREATE TABLE IF NOT EXISTS public.customs_cases (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "caseNumber" TEXT NOT NULL UNIQUE,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "clearingAgentId" TEXT REFERENCES public.clearing_agents("id") ON DELETE SET NULL,
  "clearanceLocation" TEXT NOT NULL,
  "borderPostOrPort" TEXT,
  "declarationRef" TEXT,
  "regimeType" TEXT DEFAULT 'IMPORT',
  "dutiesTaxesAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "clearingFeeAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedTotalUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DOCUMENTS_PENDING',
  "inspectionRequired" INTEGER NOT NULL DEFAULT 0,
  "inspectionNotes" TEXT,
  "submittedAt" TEXT,
  "clearedAt" TEXT,
  "notes" TEXT,
  "updatedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shipment_documents (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "customsCaseId" TEXT REFERENCES public.customs_cases("id") ON DELETE SET NULL,
  "shipmentLegId" TEXT REFERENCES public.shipment_legs("id") ON DELETE SET NULL,
  "docType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "referenceNo" TEXT,
  "fileName" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "storageBucket" TEXT DEFAULT 'shipment-documents',
  "storagePath" TEXT,
  "expiryDate" TEXT,
  "isCustomerVisible" INTEGER NOT NULL DEFAULT 1,
  "notes" TEXT,
  "uploadedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tracking_events (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "shipmentLegId" TEXT REFERENCES public.shipment_legs("id") ON DELETE SET NULL,
  "status" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "city" TEXT,
  "country" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "isIncident" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "isPublic" INTEGER NOT NULL DEFAULT 1,
  "recordedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "recordedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.gps_locations (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "shipmentLegId" TEXT REFERENCES public.shipment_legs("id") ON DELETE SET NULL,
  "vehicleId" TEXT REFERENCES public.vehicles("id") ON DELETE SET NULL,
  "driverId" TEXT REFERENCES public.drivers("id") ON DELETE SET NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "accuracyMeters" DOUBLE PRECISION,
  "speedKmh" DOUBLE PRECISION,
  "heading" DOUBLE PRECISION,
  "source" TEXT NOT NULL DEFAULT 'DRIVER_DEVICE',
  "consentVerified" INTEGER NOT NULL DEFAULT 1,
  "recordedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.delivery_confirmations (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "shipmentLegId" TEXT REFERENCES public.shipment_legs("id") ON DELETE SET NULL,
  "recipientName" TEXT NOT NULL,
  "recipientPhone" TEXT,
  "recipientIdNumber" TEXT,
  "signatureDataUrl" TEXT,
  "signatureStoragePath" TEXT,
  "photoDocumentId" TEXT REFERENCES public.shipment_documents("id") ON DELETE SET NULL,
  "conditionNotes" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "confirmedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "deliveredAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 12. FINANCE & MULTI-CURRENCY UGX LEDGERS ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_invoices (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "invoiceNumber" TEXT NOT NULL UNIQUE,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id"),
  "customerId" TEXT NOT NULL REFERENCES public.customers("id"),
  "subtotal" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "vatRate" NUMERIC(5,2) NOT NULL DEFAULT 0,
  "vatAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "creditNotesTotal" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "totalAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "paidAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "balanceDue" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedTotalUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ISSUED',
  "invoiceDate" TEXT NOT NULL,
  "dueDate" TEXT,
  "paidDate" TEXT,
  "notes" TEXT,
  "createdById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_invoice_items (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "invoiceId" TEXT NOT NULL REFERENCES public.customer_invoices("id") ON DELETE CASCADE,
  "description" TEXT NOT NULL,
  "quantity" NUMERIC(12,2) NOT NULL DEFAULT 1,
  "unitPrice" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "lineTotal" NUMERIC(14,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.credit_notes (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "creditNoteNumber" TEXT NOT NULL UNIQUE,
  "invoiceId" TEXT NOT NULL REFERENCES public.customer_invoices("id") ON DELETE CASCADE,
  "amount" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "reason" TEXT NOT NULL,
  "issuedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "issuedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_payments (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "receiptNumber" TEXT NOT NULL UNIQUE,
  "invoiceId" TEXT NOT NULL REFERENCES public.customer_invoices("id"),
  "amount" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "paymentMethod" TEXT NOT NULL,
  "referenceNumber" TEXT,
  "payerName" TEXT,
  "payerPhone" TEXT,
  "paymentDate" TEXT NOT NULL,
  "reconciliationStatus" TEXT NOT NULL DEFAULT 'RECORDED',
  "notes" TEXT,
  "recordedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transporter_invoices (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "supplierInvoiceNo" TEXT NOT NULL,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id"),
  "assignmentId" TEXT REFERENCES public.transporter_assignments("id") ON DELETE SET NULL,
  "transporterId" TEXT NOT NULL REFERENCES public.transporters("id"),
  "amount" NUMERIC(14,2) NOT NULL,
  "paidAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "balanceDue" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  "invoiceDate" TEXT NOT NULL,
  "dueDate" TEXT,
  "approvedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "approvedAt" TEXT,
  "notes" TEXT,
  "submittedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE("transporterId", "supplierInvoiceNo")
);

CREATE TABLE IF NOT EXISTS public.transporter_payments (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "voucherNumber" TEXT NOT NULL UNIQUE,
  "transporterInvoiceId" TEXT NOT NULL REFERENCES public.transporter_invoices("id"),
  "amount" NUMERIC(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "paymentMethod" TEXT NOT NULL,
  "referenceNumber" TEXT,
  "paymentDate" TEXT NOT NULL,
  "reconciliationStatus" TEXT NOT NULL DEFAULT 'RECORDED',
  "notes" TEXT,
  "recordedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shipment_expenses (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "shipmentId" TEXT NOT NULL REFERENCES public.shipments("id") ON DELETE CASCADE,
  "clearingAgentId" TEXT REFERENCES public.clearing_agents("id") ON DELETE SET NULL,
  "customsCaseId" TEXT REFERENCES public.customs_cases("id") ON DELETE SET NULL,
  "category" TEXT NOT NULL,
  "vendorName" TEXT,
  "description" TEXT NOT NULL,
  "amount" NUMERIC(14,2) NOT NULL,
  "paidAmount" NUMERIC(14,2) NOT NULL DEFAULT 0,
  "paymentStatus" TEXT NOT NULL DEFAULT 'ACCRUED',
  "currency" TEXT NOT NULL DEFAULT 'UGX',
  "exchangeRate" NUMERIC(14,4) NOT NULL DEFAULT 1,
  "convertedAmountUgx" NUMERIC(16,2) NOT NULL DEFAULT 0,
  "conversionDate" TEXT,
  "paymentMethod" TEXT,
  "referenceNumber" TEXT,
  "expenseDate" TEXT NOT NULL,
  "recordedById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 13. NOTIFICATIONS, SUPPORT TICKETS & AUDIT LOGS ──────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId" TEXT NOT NULL REFERENCES public.users("id") ON DELETE CASCADE,
  "eventType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "entityType" TEXT,
  "entityId" TEXT,
  "channelStatus" TEXT NOT NULL DEFAULT '{"IN_APP":"DELIVERED"}',
  "isRead" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "ticketNumber" TEXT NOT NULL UNIQUE,
  "customerId" TEXT NOT NULL REFERENCES public.customers("id"),
  "shipmentId" TEXT REFERENCES public.shipments("id") ON DELETE SET NULL,
  "subject" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'GENERAL',
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "resolutionNotes" TEXT,
  "createdById" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "assignedToId" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId" TEXT REFERENCES public.users("id") ON DELETE SET NULL,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT,
  "ipAddress" TEXT,
  "metadata" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── INDEXES ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_shipments_customer ON public.shipments("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS idx_shipments_status ON public.shipments("status", "createdAt");
CREATE INDEX IF NOT EXISTS idx_legs_shipment ON public.shipment_legs("shipmentId", "legSequence");
CREATE INDEX IF NOT EXISTS idx_legs_driver ON public.shipment_legs("driverId", "status");
CREATE INDEX IF NOT EXISTS idx_legs_transporter ON public.shipment_legs("transporterId", "status");
CREATE INDEX IF NOT EXISTS idx_tracking_shipment ON public.tracking_events("shipmentId", "recordedAt");
CREATE INDEX IF NOT EXISTS idx_gps_shipment ON public.gps_locations("shipmentId", "recordedAt");
CREATE INDEX IF NOT EXISTS idx_customs_shipment ON public.customs_cases("shipmentId", "status");
CREATE INDEX IF NOT EXISTS idx_docs_shipment ON public.shipment_documents("shipmentId", "expiryDate");
CREATE INDEX IF NOT EXISTS idx_cinv_customer ON public.customer_invoices("customerId", "status");
CREATE INDEX IF NOT EXISTS idx_tinv_transporter ON public.transporter_invoices("transporterId", "status");
CREATE INDEX IF NOT EXISTS idx_exp_shipment ON public.shipment_expenses("shipmentId", "category");
CREATE INDEX IF NOT EXISTS idx_notif_user ON public.notifications("userId", "isRead", "createdAt");
CREATE INDEX IF NOT EXISTS idx_audit_entity ON public.audit_logs("entity", "entityId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS idx_cpay_ref_unique ON public.customer_payments("invoiceId", "paymentMethod", "referenceNumber") WHERE "referenceNumber" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tpay_ref_unique ON public.transporter_payments("transporterInvoiceId", "paymentMethod", "referenceNumber") WHERE "referenceNumber" IS NOT NULL;

-- ── REFERENCE SEEDS ──────────────────────────────────────────────────────────
INSERT INTO public.schema_meta ("key", "value")
VALUES ('version', '2.0.0-freight-forwarding-supabase')
ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value";

INSERT INTO public.company_settings (
  "id", "companyName", "defaultCurrency", "timezone", "dateFormat", "defaultVatRate", "invoicePrefix", "nextInvoiceSeq", "trackingPrefix"
) VALUES (
  'default', 'Bainz Cargo & Logistics Ltd', 'UGX', 'Africa/Kampala', 'DD/MM/YYYY', 18.00, 'BCL-INV', 1001, 'BCL'
) ON CONFLICT ("id") DO NOTHING;

INSERT INTO public.roles ("code", "name", "description", "permissionsJson") VALUES
  ('SUPER_ADMIN', 'Super Administrator', 'Full platform control including system configuration, users, approvals, and security audit.', '["*"]'::jsonb),
  ('MANAGEMENT', 'Management', 'Operations & financial oversight, transporter bid approvals, compliance verification, and executive analytics.', '["dashboard","shipments","rfq:approve","transporters:verify","customs","finance:read","finance:approve","reports","customers"]'::jsonb),
  ('OPERATIONS', 'Operations Staff', 'Cargo bookings, multi-leg coordination, RFQ procurement, customs documentation, dispatch, and tracking.', '["dashboard","shipments","rfq:create","transporters:manage","customs","tracking","customers","support"]'::jsonb),
  ('FINANCE', 'Finance Staff', 'Customer invoicing, payment reconciliation, transporter payables, settlements, expenses, and financial reporting.', '["dashboard","finance:full","shipments:read","customers:read","transporters:read","reports"]'::jsonb),
  ('CLEARING_AGENT', 'Clearing Agent', 'Assigned customs clearance cases, declarations, duties/taxes recording, and clearance document uploads.', '["customs:assigned","documents:customs","tracking:customs"]'::jsonb),
  ('TRANSPORTER_ADMIN', 'Transporter Admin', 'Company-scoped RFQ bidding, compliance documents, awarded assignments, own vehicles/drivers, and supplier invoices.', '["portal:transporter"]'::jsonb),
  ('DRIVER', 'Driver', 'Mobile trip portal for own assigned legs, milestone updates, consent-based GPS sharing, incidents, photos, and POD signature.', '["portal:driver"]'::jsonb),
  ('CUSTOMER', 'Customer', 'Self-service customer portal for own quotation requests, bookings, tracking, authorized documents, invoices, receipts, and support.', '["portal:customer"]'::jsonb)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO public.routes ("id", "name", "originCity", "originCountry", "originPortAirport", "transitCountries", "borderPosts", "destCity", "destCountry", "destPortAirport", "defaultMode", "distanceKm", "estimatedDays", "isCrossBorder") VALUES
  ('rt-cn-mba-kla', 'China (Guangzhou) → Mombasa → Kampala', 'Guangzhou', 'China', 'Nansha Port, Guangzhou', 'Kenya', 'Mombasa Port / Malaba OSBP', 'Kampala', 'Uganda', 'Kampala ICD (Mukono)', 'MULTIMODAL', 9600, 32, 1),
  ('rt-dxb-ebb-kla', 'Dubai → Entebbe → Kampala (Airfreight)', 'Dubai', 'UAE', 'Dubai International Airport (DXB)', '', 'Entebbe Customs Cargo Centre', 'Kampala', 'Uganda', 'Entebbe International Airport (EBB)', 'AIR', 3750, 3, 1),
  ('rt-mba-kla', 'Mombasa → Kampala (Northern Corridor)', 'Mombasa', 'Kenya', 'Port of Mombasa (Kilindini)', 'Kenya', 'Malaba OSBP / Busia', 'Kampala', 'Uganda', 'Kampala Warehouse', 'ROAD', 1150, 4, 1),
  ('rt-nbo-kla', 'Nairobi → Kampala', 'Nairobi', 'Kenya', 'Nairobi ICD', '', 'Malaba / Busia', 'Kampala', 'Uganda', 'Kampala', 'ROAD', 660, 2, 1),
  ('rt-kla-kgl', 'Kampala → Kigali', 'Kampala', 'Uganda', '', '', 'Katuna / Mirama Hills', 'Kigali', 'Rwanda', 'Kigali Logistics Platform', 'ROAD', 510, 2, 1),
  ('rt-kla-jba', 'Kampala → Juba', 'Kampala', 'Uganda', '', '', 'Elegu / Nimule', 'Juba', 'South Sudan', 'Juba Depot', 'ROAD', 640, 3, 1),
  ('rt-dar-kla', 'Dar es Salaam → Kampala (Central Corridor)', 'Dar es Salaam', 'Tanzania', 'Port of Dar es Salaam', 'Tanzania', 'Mutukula Border Post', 'Kampala', 'Uganda', 'Kampala', 'ROAD', 1480, 5, 1)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public.goods_types ("id", "name", "description", "isHazardous", "isPerishable") VALUES
  ('gt-gen', 'General Commercial Merchandise', 'Containerized and palletized wholesale & retail goods', 0, 0),
  ('gt-mach', 'Industrial & Construction Machinery', 'Generators, spare parts, solar kits, and engineering equipment', 0, 0),
  ('gt-elec', 'Electronics & Telecom Hardware', 'IT hardware, inverters, and communications equipment', 0, 0),
  ('gt-agro', 'Agricultural Produce & Coffee', 'Export-grade bagged coffee, cocoa, grains, and tea', 0, 1),
  ('gt-pharma', 'Medical & Pharmaceutical Supplies', 'Temperature-monitored hospital consumables and diagnostics', 0, 1)
ON CONFLICT ("id") DO NOTHING;
