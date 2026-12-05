// server.ts
import "dotenv/config";
import express from "express";
import fs8 from "fs";
import helmet from "helmet";
import http from "http";
import multer4 from "multer";
import path5 from "path";
import { Server as SocketIOServer } from "socket.io";
import { fileURLToPath } from "url";

// server/config.ts
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
var isProduction = process.env.NODE_ENV === "production";
var isVercel = Boolean(process.env.VERCEL);
var runtimeDataDir = isVercel ? path.join(os.tmpdir(), "bainz") : path.resolve(process.cwd(), "data");
var FORBIDDEN_SECRETS = /* @__PURE__ */ new Set([
  "change_this_to_a_random_64_char_string",
  "change_this_in_production_please",
  "change_this_to_a_long_random_secret_string_minimum_32_chars",
  "secret",
  "jwt_secret"
]);
function resolveJwtSecret() {
  const configured = (process.env.JWT_SECRET || "").trim();
  if (configured && configured.length >= 32 && !FORBIDDEN_SECRETS.has(configured)) {
    return configured;
  }
  if (isProduction) {
    throw new Error(
      "SECURITY ERROR: JWT_SECRET must be set to a cryptographically random string of at least 32 characters in production."
    );
  }
  fs.mkdirSync(runtimeDataDir, { recursive: true });
  const secretFile = path.join(runtimeDataDir, ".dev_jwt_secret");
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(secretFile, generated, { mode: 384 });
  return generated;
}
function resolveGpsSecret() {
  const configured = (process.env.GPS_WEBHOOK_SECRET || "").trim();
  if (configured) return configured;
  fs.mkdirSync(runtimeDataDir, { recursive: true });
  const secretFile = path.join(runtimeDataDir, ".dev_gps_secret");
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, "utf8").trim();
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretFile, generated, { mode: 384 });
  return generated;
}
var UPLOAD_ROOT = process.env.UPLOAD_DIR ? path.resolve(process.cwd(), process.env.UPLOAD_DIR) : isVercel ? path.join(runtimeDataDir, "uploads") : path.resolve(process.cwd(), "uploads");
var DOCS_UPLOAD_DIR = path.join(UPLOAD_ROOT, "documents");
var TRANSPORTER_DOCS_DIR = path.join(UPLOAD_ROOT, "transporter-docs");
var POD_UPLOAD_DIR = path.join(UPLOAD_ROOT, "pod");
var LOGOS_UPLOAD_DIR = path.join(UPLOAD_ROOT, "logos");
var SQLITE_DB_PATH = process.env.SQLITE_DB_PATH ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH) : path.join(runtimeDataDir, "bainz.db");
fs.mkdirSync(path.dirname(SQLITE_DB_PATH), { recursive: true });
fs.mkdirSync(DOCS_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(TRANSPORTER_DOCS_DIR, { recursive: true });
fs.mkdirSync(POD_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(LOGOS_UPLOAD_DIR, { recursive: true });
var config = {
  isProduction,
  port: Number(process.env.PORT || 3e3),
  allowedOrigin: (process.env.ALLOWED_ORIGIN || process.env.APP_URL || "").trim(),
  allowDemoWorkspaces: false,
  // Public demo workspaces and account switching are disabled in every environment.
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "12h",
  gpsWebhookSecret: resolveGpsSecret(),
  defaultCurrency: "UGX",
  defaultCountry: "Uganda",
  defaultTimezone: "Africa/Kampala",
  defaultCallingCode: "+256",
  // External provider presence flags (never pretend active if unconfigured)
  providers: {
    emailConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
    smsConfigured: Boolean(process.env.SMS_API_KEY && process.env.SMS_SENDER_ID),
    whatsappConfigured: Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_ID),
    supabaseUrlConfigured: Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim()),
    supabaseAuthConfigured: Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim() && (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim()
    ),
    supabaseDatabaseConfigured: Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim() && (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()
    ),
    supabaseStorageConfigured: Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim() && (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()
    )
  }
};
var USER_ROLES = [
  "SUPER_ADMIN",
  "MANAGEMENT",
  "OPERATIONS",
  "FINANCE",
  "CLEARING_AGENT",
  "TRANSPORTER_ADMIN",
  "DRIVER",
  "CUSTOMER"
];
var CURRENCIES = ["UGX", "USD", "EUR", "KES", "TZS", "RWF", "CNY", "AED"];
var SHIPMENT_MODES = ["ROAD", "SEA", "AIR", "MULTIMODAL"];
var LEG_MODES = ["ROAD", "SEA", "AIR", "RAIL", "LAST_MILE"];
var CARGO_SCOPES = ["DOMESTIC", "CROSS_BORDER", "INTERNATIONAL"];
var SHIPMENT_STATUSES = [
  "BOOKING_RECEIVED",
  "AWAITING_COLLECTION",
  "CARGO_COLLECTED",
  "WAREHOUSE_RECEIVED",
  "DOCUMENTATION_PROCESSING",
  "CUSTOMS_PROCESSING",
  "DISPATCHED",
  "IN_TRANSIT",
  "DESTINATION_ARRIVAL",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "DELAYED",
  "EXCEPTION_REPORTED",
  "CANCELLED"
];
var LEG_STATUSES = [
  "PLANNED",
  "ASSIGNED",
  "COLLECTED",
  "IN_TRANSIT",
  "ARRIVED",
  "COMPLETED",
  "DELAYED",
  "EXCEPTION"
];
var VERIFICATION_STATUSES = [
  "PENDING_VERIFICATION",
  "VERIFIED",
  "REJECTED",
  "SUSPENDED"
];
var CUSTOMS_STATUSES = [
  "NOT_REQUIRED",
  "DOCUMENTS_PENDING",
  "DECLARATION_FILED",
  "BORDER_PROCESSING",
  "INSPECTION_HOLD",
  "DUTIES_ASSESSED",
  "DUTIES_SETTLED",
  "CLEARED"
];
var DOCUMENT_TYPES = [
  "COMMERCIAL_INVOICE",
  "PACKING_LIST",
  "CARGO_MANIFEST",
  "BILL_OF_LADING",
  "AIRWAY_BILL",
  "DELIVERY_NOTE",
  "CERTIFICATE_OF_ORIGIN",
  "PERMIT_LICENCE",
  "CUSTOMS_DECLARATION",
  "CUSTOMS_RELEASE",
  "INSPECTION_REPORT",
  "POD",
  "CARGO_PHOTO",
  "OTHER"
];
var TRANSPORTER_DOC_TYPES = [
  "BUSINESS_REGISTRATION",
  "TAX_CLEARANCE",
  "GOODS_IN_TRANSIT_INSURANCE",
  "THIRD_PARTY_INSURANCE",
  "OPERATING_LICENCE",
  "COMESA_PERMIT",
  "OTHER"
];
var PAYMENT_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "MTN_MOMO",
  "AIRTEL_MONEY",
  "CHEQUE"
];
var EXPENSE_CATEGORIES = [
  "CLEARING_AGENT",
  "CUSTOMS_DUTIES",
  "HANDLING_STORAGE",
  "PORT_AIRPORT_CHARGES",
  "BORDER_FEES",
  "CARGO_INSURANCE",
  "DOCUMENTATION",
  "OTHER"
];
var VEHICLE_TYPES = [
  "TRUCK",
  "TRAILER",
  "CONTAINER_CARRIER",
  "TANKER",
  "REFRIGERATED",
  "FLATBED",
  "BOX_BODY",
  "PICKUP",
  "VAN"
];

// server/db.ts
import Database from "better-sqlite3";
import crypto2 from "crypto";
import fs2 from "fs";
var TARGET_SCHEMA_VERSION = "2.0.0-freight-forwarding";
function openCleanDatabase() {
  let conn = new Database(SQLITE_DB_PATH);
  conn.pragma("journal_mode = WAL");
  conn.pragma("foreign_keys = ON");
  const hasMeta = conn.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_meta'").get();
  let version = null;
  if (hasMeta) {
    const row = conn.prepare("SELECT value FROM schema_meta WHERE key = 'version'").get();
    version = row?.value ?? null;
  }
  const hasTables = conn.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get();
  if (hasTables.c > 0 && version !== TARGET_SCHEMA_VERSION) {
    conn.close();
    const backupPath = `${SQLITE_DB_PATH}.v1.bak`;
    try {
      if (fs2.existsSync(SQLITE_DB_PATH)) {
        fs2.copyFileSync(SQLITE_DB_PATH, backupPath);
        fs2.unlinkSync(SQLITE_DB_PATH);
      }
      for (const suffix of ["-wal", "-shm"]) {
        if (fs2.existsSync(`${SQLITE_DB_PATH}${suffix}`)) {
          fs2.unlinkSync(`${SQLITE_DB_PATH}${suffix}`);
        }
      }
    } catch {
    }
    conn = new Database(SQLITE_DB_PATH);
    conn.pragma("journal_mode = WAL");
    conn.pragma("foreign_keys = ON");
  }
  return conn;
}
var db = openCleanDatabase();
function newId() {
  return crypto2.randomUUID();
}
function generateNextCustomerCode() {
  const existing = db.prepare("SELECT customerCode FROM customers WHERE customerCode LIKE 'BCL-CUS-%'").all();
  let maxSeq = 0;
  for (const row of existing) {
    const num = Number(row.customerCode.replace("BCL-CUS-", ""));
    if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
  }
  const checkStmt = db.prepare("SELECT id FROM customers WHERE customerCode = ?");
  let seq = maxSeq + 1;
  while (checkStmt.get(`BCL-CUS-${String(seq).padStart(4, "0")}`)) {
    seq += 1;
  }
  return `BCL-CUS-${String(seq).padStart(4, "0")}`;
}
function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_settings (
      id TEXT PRIMARY KEY DEFAULT 'default',
      companyName TEXT NOT NULL DEFAULT 'Bainz Cargo & Logistics Ltd',
      logoUrl TEXT,
      address TEXT,
      phone TEXT,
      secondaryPhone TEXT,
      email TEXT,
      website TEXT,
      registrationNo TEXT,
      tin TEXT,
      defaultCurrency TEXT NOT NULL DEFAULT 'UGX',
      timezone TEXT NOT NULL DEFAULT 'Africa/Kampala',
      dateFormat TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
      defaultVatRate REAL NOT NULL DEFAULT 18,
      invoicePrefix TEXT NOT NULL DEFAULT 'BCL-INV',
      nextInvoiceSeq INTEGER NOT NULL DEFAULT 1001,
      trackingPrefix TEXT NOT NULL DEFAULT 'BCL',
      paymentInstructions TEXT,
      invoiceTerms TEXT,
      businessDocsNotes TEXT,
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 1. Roles
    CREATE TABLE IF NOT EXISTS roles (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      permissionsJson TEXT NOT NULL
    );

    -- 2. Customers (Shippers / Importers / Exporters)
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      companyName TEXT NOT NULL,
      contactPerson TEXT,
      phone TEXT,
      email TEXT,
      tin TEXT,
      registrationNo TEXT,
      address TEXT,
      city TEXT,
      country TEXT NOT NULL DEFAULT 'Uganda',
      billingCurrency TEXT NOT NULL DEFAULT 'UGX',
      paymentTermsDays INTEGER NOT NULL DEFAULT 14,
      notes TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. Independent Transporters (Outsourced Freight Partners)
    CREATE TABLE IF NOT EXISTS transporters (
      id TEXT PRIMARY KEY,
      businessName TEXT NOT NULL,
      contactPerson TEXT,
      phone TEXT,
      email TEXT,
      country TEXT NOT NULL DEFAULT 'Uganda',
      operatingRegions TEXT,
      availableRoutes TEXT,
      transportServices TEXT,
      vehicleTypes TEXT,
      pricingNotes TEXT,
      bankName TEXT,
      bankAccountName TEXT,
      bankAccountNo TEXT,
      mobileMoneyNumber TEXT,
      mobileMoneyProvider TEXT,
      tin TEXT,
      registrationNo TEXT,
      verificationStatus TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
      verifiedAt TEXT,
      verifiedById TEXT,
      verificationNotes TEXT,
      rating REAL NOT NULL DEFAULT 0,
      completedJobsCount INTEGER NOT NULL DEFAULT 0,
      onTimeJobsCount INTEGER NOT NULL DEFAULT 0,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. Transporter Compliance Documents (Mandatory before cargo assignment)
    CREATE TABLE IF NOT EXISTS transporter_documents (
      id TEXT PRIMARY KEY,
      transporterId TEXT NOT NULL REFERENCES transporters(id) ON DELETE CASCADE,
      docType TEXT NOT NULL,
      title TEXT NOT NULL,
      documentNumber TEXT,
      fileName TEXT NOT NULL,
      originalName TEXT NOT NULL,
      mimeType TEXT NOT NULL,
      sizeBytes INTEGER NOT NULL,
      storageBucket TEXT DEFAULT 'transporter-documents',
      storagePath TEXT,
      expiryDate TEXT,
      verificationStatus TEXT NOT NULL DEFAULT 'PENDING',
      verifiedById TEXT,
      notes TEXT,
      uploadedById TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. Clearing Agents (Customs Documentation & Border Clearance Partners)
    CREATE TABLE IF NOT EXISTS clearing_agents (
      id TEXT PRIMARY KEY,
      companyName TEXT NOT NULL,
      contactPerson TEXT,
      phone TEXT,
      email TEXT,
      country TEXT NOT NULL DEFAULT 'Uganda',
      borderPosts TEXT,
      portsAirports TEXT,
      licenceNumber TEXT,
      licenceExpiry TEXT,
      bankPaymentDetails TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 6. Transporter-Owned Vehicles (Never assumed Bainz-owned)
    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      transporterId TEXT NOT NULL REFERENCES transporters(id) ON DELETE CASCADE,
      registrationNo TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      capacityTonnes REAL NOT NULL,
      bodyType TEXT,
      make TEXT,
      model TEXT,
      year INTEGER,
      insuranceExpiry TEXT,
      fitnessExpiry TEXT,
      comesaPermitExpiry TEXT,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. Transporter-Employed Drivers (Never assumed Bainz payroll)
    CREATE TABLE IF NOT EXISTS drivers (
      id TEXT PRIMARY KEY,
      transporterId TEXT NOT NULL REFERENCES transporters(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      licenseNo TEXT NOT NULL UNIQUE,
      licenseClass TEXT,
      licenseExpiry TEXT,
      nationalIdOrPassport TEXT,
      country TEXT NOT NULL DEFAULT 'Uganda',
      emergencyContact TEXT,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 8. Users (Staff, Management, Clearing Agents, Transporter Admins, Drivers, Customers)
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      supabaseUserId TEXT UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL REFERENCES roles(code),
      phone TEXT,
      avatarUrl TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      mustChangePassword INTEGER NOT NULL DEFAULT 0,
      tokenVersion INTEGER NOT NULL DEFAULT 0,
      failedLoginAttempts INTEGER NOT NULL DEFAULT 0,
      lockedUntil TEXT,
      customerId TEXT REFERENCES customers(id) ON DELETE SET NULL,
      transporterId TEXT REFERENCES transporters(id) ON DELETE SET NULL,
      driverId TEXT REFERENCES drivers(id) ON DELETE SET NULL,
      clearingAgentId TEXT REFERENCES clearing_agents(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Reference Catalogs: Routes, Goods Types, Freight Rates
    CREATE TABLE IF NOT EXISTS routes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      originCity TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      originPortAirport TEXT,
      transitCountries TEXT,
      borderPosts TEXT,
      destCity TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      destPortAirport TEXT,
      defaultMode TEXT NOT NULL DEFAULT 'ROAD',
      distanceKm REAL,
      estimatedDays INTEGER,
      isCrossBorder INTEGER NOT NULL DEFAULT 0,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS goods_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      isHazardous INTEGER NOT NULL DEFAULT 0,
      isPerishable INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS freight_rates (
      id TEXT PRIMARY KEY,
      routeId TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
      transportMode TEXT NOT NULL DEFAULT 'ROAD',
      vehicleType TEXT,
      pricingModel TEXT NOT NULL DEFAULT 'FLAT',
      rateAmount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      notes TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Customer Freight Quotations (with FX snapshot)
    CREATE TABLE IF NOT EXISTS customer_quotations (
      id TEXT PRIMARY KEY,
      quoteNumber TEXT NOT NULL UNIQUE,
      customerId TEXT NOT NULL REFERENCES customers(id),
      routeId TEXT REFERENCES routes(id) ON DELETE SET NULL,
      shipmentMode TEXT NOT NULL DEFAULT 'ROAD',
      cargoScope TEXT NOT NULL DEFAULT 'CROSS_BORDER',
      originCity TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      originPortAirport TEXT,
      destCity TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      destPortAirport TEXT,
      deliveryAddress TEXT,
      cargoDescription TEXT,
      weightKg REAL,
      volumeCbm REAL,
      freightAmount REAL NOT NULL DEFAULT 0,
      customsHandling REAL NOT NULL DEFAULT 0,
      handlingStorage REAL NOT NULL DEFAULT 0,
      otherCharges REAL NOT NULL DEFAULT 0,
      vatRate REAL NOT NULL DEFAULT 0,
      vatAmount REAL NOT NULL DEFAULT 0,
      totalAmount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      status TEXT NOT NULL DEFAULT 'REQUESTED',
      validUntil TEXT,
      notes TEXT,
      requestedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 9. Main Shipments (Multimodal International & Regional Cargo Records)
    CREATE TABLE IF NOT EXISTS shipments (
      id TEXT PRIMARY KEY,
      shipmentNumber TEXT NOT NULL UNIQUE,
      trackingNumber TEXT NOT NULL UNIQUE,
      customerId TEXT NOT NULL REFERENCES customers(id),
      customerQuotationId TEXT REFERENCES customer_quotations(id) ON DELETE SET NULL,
      routeId TEXT REFERENCES routes(id) ON DELETE SET NULL,
      goodsTypeId TEXT REFERENCES goods_types(id) ON DELETE SET NULL,
      shipmentMode TEXT NOT NULL DEFAULT 'ROAD',
      cargoScope TEXT NOT NULL DEFAULT 'CROSS_BORDER',
      cargoDescription TEXT,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      originCity TEXT NOT NULL,
      originPortAirport TEXT,
      transitCountries TEXT,
      borderPost TEXT,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      destCity TEXT NOT NULL,
      destPortAirport TEXT,
      deliveryAddress TEXT,
      customsClearanceLocation TEXT,
      consigneeName TEXT,
      consigneePhone TEXT,
      waybillOrBlNo TEXT,
      weightKg REAL,
      weightUnit TEXT NOT NULL DEFAULT 'kg',
      volumeCbm REAL,
      packageCount INTEGER NOT NULL DEFAULT 1,
      agreedCustomerRevenue REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedRevenueUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      bookingDate TEXT NOT NULL DEFAULT (datetime('now')),
      deliveryDeadline TEXT,
      actualDelivery TEXT,
      status TEXT NOT NULL DEFAULT 'BOOKING_RECEIVED',
      manualStatusOverride INTEGER NOT NULL DEFAULT 0,
      operationsOfficerId TEXT REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 10. Shipment Cargo Items
    CREATE TABLE IF NOT EXISTS shipment_items (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      hsCode TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      packageType TEXT,
      weightKg REAL,
      volumeCbm REAL,
      declaredValue REAL,
      currency TEXT NOT NULL DEFAULT 'USD',
      isHazardous INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 11. Multi-Leg Shipment Stages (China -> Mombasa -> Kampala -> Final Address)
    CREATE TABLE IF NOT EXISTS shipment_legs (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      legSequence INTEGER NOT NULL,
      transportMode TEXT NOT NULL DEFAULT 'ROAD',
      originLocation TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      destLocation TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      transporterId TEXT REFERENCES transporters(id) ON DELETE SET NULL,
      externalCarrierName TEXT,
      vehicleId TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      driverId TEXT REFERENCES drivers(id) ON DELETE SET NULL,
      operationsOfficerId TEXT REFERENCES users(id) ON DELETE SET NULL,
      plannedDeparture TEXT,
      actualDeparture TEXT,
      estimatedArrival TEXT,
      actualArrival TEXT,
      agreedCost REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedCostUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      status TEXT NOT NULL DEFAULT 'PLANNED',
      requiredDocuments TEXT,
      gpsSharingConsent INTEGER NOT NULL DEFAULT 0,
      instructions TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 12. Outsourced Transport Procurement Requests (RFQs)
    CREATE TABLE IF NOT EXISTS rfqs (
      id TEXT PRIMARY KEY,
      rfqNumber TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      shipmentId TEXT REFERENCES shipments(id) ON DELETE SET NULL,
      shipmentLegId TEXT REFERENCES shipment_legs(id) ON DELETE SET NULL,
      customerId TEXT REFERENCES customers(id) ON DELETE SET NULL,
      originLocation TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      destLocation TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      transportMode TEXT NOT NULL DEFAULT 'ROAD',
      vehicleType TEXT NOT NULL DEFAULT 'TRAILER',
      weightKg REAL,
      volumeCbm REAL,
      cargoSummary TEXT,
      pickupDate TEXT NOT NULL,
      deliveryDeadline TEXT,
      targetBudget REAL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      status TEXT NOT NULL DEFAULT 'OPEN',
      awardedBidId TEXT,
      recommendedBidId TEXT,
      approvalNotes TEXT,
      approvedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      approvedAt TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      expiresAt TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 13. Targeted Transporter RFQ Invitations
    CREATE TABLE IF NOT EXISTS rfq_invitations (
      id TEXT PRIMARY KEY,
      rfqId TEXT NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
      transporterId TEXT NOT NULL REFERENCES transporters(id) ON DELETE CASCADE,
      invitedAt TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'INVITED',
      UNIQUE(rfqId, transporterId)
    );

    -- 14. Transporter Bids (Competing Quotations)
    CREATE TABLE IF NOT EXISTS transporter_bids (
      id TEXT PRIMARY KEY,
      rfqId TEXT NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
      transporterId TEXT NOT NULL REFERENCES transporters(id),
      submittedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      quotedAmount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      estimatedTransitDays INTEGER,
      proposedVehicleType TEXT,
      validUntil TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'SUBMITTED',
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 15. Awarded Transporter Assignments (Contracts)
    CREATE TABLE IF NOT EXISTS transporter_assignments (
      id TEXT PRIMARY KEY,
      assignmentNumber TEXT NOT NULL UNIQUE,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      shipmentLegId TEXT REFERENCES shipment_legs(id) ON DELETE SET NULL,
      rfqId TEXT REFERENCES rfqs(id) ON DELETE SET NULL,
      bidId TEXT REFERENCES transporter_bids(id) ON DELETE SET NULL,
      transporterId TEXT NOT NULL REFERENCES transporters(id),
      vehicleId TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      driverId TEXT REFERENCES drivers(id) ON DELETE SET NULL,
      agreedAmount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      awardMethod TEXT NOT NULL DEFAULT 'COMPETITIVE_RFQ',
      approvalRationale TEXT,
      approvedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'ASSIGNED',
      performanceRating INTEGER,
      performanceNotes TEXT,
      assignedAt TEXT NOT NULL DEFAULT (datetime('now')),
      completedAt TEXT,
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 16. Customs Clearance Cases
    CREATE TABLE IF NOT EXISTS customs_cases (
      id TEXT PRIMARY KEY,
      caseNumber TEXT NOT NULL UNIQUE,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      clearingAgentId TEXT REFERENCES clearing_agents(id) ON DELETE SET NULL,
      clearanceLocation TEXT NOT NULL,
      borderPostOrPort TEXT,
      declarationRef TEXT,
      regimeType TEXT DEFAULT 'IMPORT',
      dutiesTaxesAmount REAL NOT NULL DEFAULT 0,
      clearingFeeAmount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedTotalUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      status TEXT NOT NULL DEFAULT 'DOCUMENTS_PENDING',
      inspectionRequired INTEGER NOT NULL DEFAULT 0,
      inspectionNotes TEXT,
      submittedAt TEXT,
      clearedAt TEXT,
      notes TEXT,
      updatedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 17. Cargo & Customs Documents (with expiry alerts and customer visibility flag)
    CREATE TABLE IF NOT EXISTS shipment_documents (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      customsCaseId TEXT REFERENCES customs_cases(id) ON DELETE SET NULL,
      shipmentLegId TEXT REFERENCES shipment_legs(id) ON DELETE SET NULL,
      docType TEXT NOT NULL,
      title TEXT NOT NULL,
      referenceNo TEXT,
      fileName TEXT NOT NULL,
      originalName TEXT NOT NULL,
      mimeType TEXT NOT NULL,
      sizeBytes INTEGER NOT NULL,
      storageBucket TEXT DEFAULT 'shipment-documents',
      storagePath TEXT,
      expiryDate TEXT,
      isCustomerVisible INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      uploadedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 18. Tracking Events (Milestones, Border Events, Delays & Incidents)
    CREATE TABLE IF NOT EXISTS tracking_events (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      shipmentLegId TEXT REFERENCES shipment_legs(id) ON DELETE SET NULL,
      status TEXT NOT NULL,
      location TEXT NOT NULL,
      city TEXT,
      country TEXT,
      latitude REAL,
      longitude REAL,
      isIncident INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      isPublic INTEGER NOT NULL DEFAULT 1,
      recordedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      recordedAt TEXT NOT NULL DEFAULT (datetime('now')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 19. Real GPS Locations (Consent-Verified Active Trip Coordinates Only)
    CREATE TABLE IF NOT EXISTS gps_locations (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      shipmentLegId TEXT REFERENCES shipment_legs(id) ON DELETE SET NULL,
      vehicleId TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      driverId TEXT REFERENCES drivers(id) ON DELETE SET NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracyMeters REAL,
      speedKmh REAL,
      heading REAL,
      source TEXT NOT NULL DEFAULT 'DRIVER_DEVICE',
      consentVerified INTEGER NOT NULL DEFAULT 1,
      recordedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 20. Digital Delivery Confirmations (POD + Recipient Signature + Photo)
    CREATE TABLE IF NOT EXISTS delivery_confirmations (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      shipmentLegId TEXT REFERENCES shipment_legs(id) ON DELETE SET NULL,
      recipientName TEXT NOT NULL,
      recipientPhone TEXT,
      recipientIdNumber TEXT,
      signatureDataUrl TEXT,
      signatureStoragePath TEXT,
      photoDocumentId TEXT REFERENCES shipment_documents(id) ON DELETE SET NULL,
      conditionNotes TEXT,
      latitude REAL,
      longitude REAL,
      confirmedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      deliveredAt TEXT NOT NULL DEFAULT (datetime('now')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 21. Customer Invoices (Accounts Receivable)
    CREATE TABLE IF NOT EXISTS customer_invoices (
      id TEXT PRIMARY KEY,
      invoiceNumber TEXT NOT NULL UNIQUE,
      shipmentId TEXT NOT NULL REFERENCES shipments(id),
      customerId TEXT NOT NULL REFERENCES customers(id),
      subtotal REAL NOT NULL DEFAULT 0,
      vatRate REAL NOT NULL DEFAULT 0,
      vatAmount REAL NOT NULL DEFAULT 0,
      creditNotesTotal REAL NOT NULL DEFAULT 0,
      totalAmount REAL NOT NULL DEFAULT 0,
      paidAmount REAL NOT NULL DEFAULT 0,
      balanceDue REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedTotalUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      status TEXT NOT NULL DEFAULT 'ISSUED',
      invoiceDate TEXT NOT NULL,
      dueDate TEXT,
      paidDate TEXT,
      notes TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 21b. Customer Invoice Line Items
    CREATE TABLE IF NOT EXISTS customer_invoice_items (
      id TEXT PRIMARY KEY,
      invoiceId TEXT NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unitPrice REAL NOT NULL DEFAULT 0,
      lineTotal REAL NOT NULL DEFAULT 0
    );

    -- 21c. Customer Credit Notes
    CREATE TABLE IF NOT EXISTS credit_notes (
      id TEXT PRIMARY KEY,
      creditNoteNumber TEXT NOT NULL UNIQUE,
      invoiceId TEXT NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      issuedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      issuedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 22. Customer Payments (Receipts & Reconciliation)
    CREATE TABLE IF NOT EXISTS customer_payments (
      id TEXT PRIMARY KEY,
      receiptNumber TEXT NOT NULL UNIQUE,
      invoiceId TEXT NOT NULL REFERENCES customer_invoices(id),
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      paymentMethod TEXT NOT NULL,
      referenceNumber TEXT,
      payerName TEXT,
      payerPhone TEXT,
      paymentDate TEXT NOT NULL,
      reconciliationStatus TEXT NOT NULL DEFAULT 'RECORDED',
      notes TEXT,
      recordedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 23. Transporter Invoices (Supplier Payables)
    CREATE TABLE IF NOT EXISTS transporter_invoices (
      id TEXT PRIMARY KEY,
      supplierInvoiceNo TEXT NOT NULL,
      shipmentId TEXT NOT NULL REFERENCES shipments(id),
      assignmentId TEXT REFERENCES transporter_assignments(id) ON DELETE SET NULL,
      transporterId TEXT NOT NULL REFERENCES transporters(id),
      amount REAL NOT NULL,
      paidAmount REAL NOT NULL DEFAULT 0,
      balanceDue REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
      invoiceDate TEXT NOT NULL,
      dueDate TEXT,
      approvedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      approvedAt TEXT,
      notes TEXT,
      submittedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(transporterId, supplierInvoiceNo)
    );

    -- 24. Transporter Payments (Supplier Settlements)
    CREATE TABLE IF NOT EXISTS transporter_payments (
      id TEXT PRIMARY KEY,
      voucherNumber TEXT NOT NULL UNIQUE,
      transporterInvoiceId TEXT NOT NULL REFERENCES transporter_invoices(id),
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      paymentMethod TEXT NOT NULL,
      referenceNumber TEXT,
      paymentDate TEXT NOT NULL,
      reconciliationStatus TEXT NOT NULL DEFAULT 'RECORDED',
      notes TEXT,
      recordedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 25. Other Direct Shipment Expenses (Clearing Agent, Customs Duties, Handling/Storage, Port Charges)
    CREATE TABLE IF NOT EXISTS shipment_expenses (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      clearingAgentId TEXT REFERENCES clearing_agents(id) ON DELETE SET NULL,
      customsCaseId TEXT REFERENCES customs_cases(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      vendorName TEXT,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      paidAmount REAL NOT NULL DEFAULT 0,
      paymentStatus TEXT NOT NULL DEFAULT 'ACCRUED',
      currency TEXT NOT NULL DEFAULT 'UGX',
      exchangeRate REAL NOT NULL DEFAULT 1,
      convertedAmountUgx REAL NOT NULL DEFAULT 0,
      conversionDate TEXT,
      paymentMethod TEXT,
      referenceNumber TEXT,
      expenseDate TEXT NOT NULL,
      recordedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 26. Notifications (Event-Driven + Honest External Channel Status)
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      eventType TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entityType TEXT,
      entityId TEXT,
      channelStatus TEXT NOT NULL DEFAULT '{"IN_APP":"DELIVERED"}',
      isRead INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 27. Customer Support & Complaints
    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticketNumber TEXT NOT NULL UNIQUE,
      customerId TEXT NOT NULL REFERENCES customers(id),
      shipmentId TEXT REFERENCES shipments(id) ON DELETE SET NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'GENERAL',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      resolutionNotes TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      assignedToId TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 28. Immutable Audit Logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      userId TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entityId TEXT,
      ipAddress TEXT,
      metadata TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_shipments_customer ON shipments(customerId, createdAt);
    CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status, createdAt);
    CREATE INDEX IF NOT EXISTS idx_legs_shipment ON shipment_legs(shipmentId, legSequence);
    CREATE INDEX IF NOT EXISTS idx_legs_driver ON shipment_legs(driverId, status);
    CREATE INDEX IF NOT EXISTS idx_legs_transporter ON shipment_legs(transporterId, status);
    CREATE INDEX IF NOT EXISTS idx_tracking_shipment ON tracking_events(shipmentId, recordedAt);
    CREATE INDEX IF NOT EXISTS idx_gps_shipment ON gps_locations(shipmentId, recordedAt);
    CREATE INDEX IF NOT EXISTS idx_customs_shipment ON customs_cases(shipmentId, status);
    CREATE INDEX IF NOT EXISTS idx_docs_shipment ON shipment_documents(shipmentId, expiryDate);
    CREATE INDEX IF NOT EXISTS idx_cinv_customer ON customer_invoices(customerId, status);
    CREATE INDEX IF NOT EXISTS idx_tinv_transporter ON transporter_invoices(transporterId, status);
    CREATE INDEX IF NOT EXISTS idx_exp_shipment ON shipment_expenses(shipmentId, category);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(userId, isRead, createdAt);
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity, entityId, createdAt);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cpay_ref_unique ON customer_payments(invoiceId, paymentMethod, referenceNumber) WHERE referenceNumber IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tpay_ref_unique ON transporter_payments(transporterInvoiceId, paymentMethod, referenceNumber) WHERE referenceNumber IS NOT NULL;
  `);
  const ensureColumn = (table, column, definition) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };
  ensureColumn("users", "supabaseUserId", "TEXT");
  ensureColumn("users", "avatarUrl", "TEXT");
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_supabase_uid ON users(supabaseUserId) WHERE supabaseUserId IS NOT NULL`);
  ensureColumn("transporter_documents", "storageBucket", `TEXT DEFAULT 'transporter-documents'`);
  ensureColumn("transporter_documents", "storagePath", "TEXT");
  ensureColumn("shipment_documents", "storageBucket", `TEXT DEFAULT 'shipment-documents'`);
  ensureColumn("shipment_documents", "storagePath", "TEXT");
  ensureColumn("delivery_confirmations", "signatureStoragePath", "TEXT");
  ensureColumn("delivery_confirmations", "deliveryLocation", "TEXT");
  ensureColumn("customers", "customerCode", "TEXT");
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_code ON customers(customerCode) WHERE customerCode IS NOT NULL`);
  ensureColumn("shipments", "packagingInfo", "TEXT");
  ensureColumn("shipments", "specialInstructions", "TEXT");
  ensureColumn("shipments", "additionalCharges", "REAL NOT NULL DEFAULT 0");
  ensureColumn("shipments", "transporterId", "TEXT");
  ensureColumn("shipments", "driverId", "TEXT");
  ensureColumn("shipments", "vehicleReg", "TEXT");
  ensureColumn("tracking_events", "previousStatus", "TEXT");
  ensureColumn("drivers", "vehicleId", "TEXT");
  const customersWithoutCode = db.prepare(`SELECT id FROM customers WHERE customerCode IS NULL OR customerCode = '' ORDER BY createdAt ASC`).all();
  if (customersWithoutCode.length > 0) {
    const existingCount = db.prepare(`SELECT COUNT(*) as c FROM customers WHERE customerCode IS NOT NULL AND customerCode != ''`).get().c;
    const updCode = db.prepare("UPDATE customers SET customerCode = ? WHERE id = ?");
    customersWithoutCode.forEach((row, idx) => {
      const seq = existingCount + idx + 1;
      updCode.run(`BCL-CUS-${String(seq).padStart(4, "0")}`, row.id);
    });
  }
  db.prepare(`INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('version', ?)`).run(TARGET_SCHEMA_VERSION);
  const hasSettings = db.prepare("SELECT id FROM company_settings WHERE id = ?").get("default");
  if (!hasSettings) {
    db.prepare(`
      INSERT INTO company_settings (
        id, companyName, defaultCurrency, timezone, dateFormat, defaultVatRate, invoicePrefix, nextInvoiceSeq, trackingPrefix
      ) VALUES ('default', 'Bainz Cargo & Logistics Ltd', 'UGX', 'Africa/Kampala', 'DD/MM/YYYY', 18, 'BCL-INV', 1001, 'BCL')
    `).run();
  }
  const roleSeeds = [
    ["SUPER_ADMIN", "Super Administrator", "Full platform control including system configuration, users, approvals, and security audit.", ["*"]],
    ["MANAGEMENT", "Management", "Operations & financial oversight, transporter bid approvals, compliance verification, and executive analytics.", ["dashboard", "shipments", "rfq:approve", "transporters:verify", "customs", "finance:read", "finance:approve", "reports", "customers"]],
    ["OPERATIONS", "Operations Staff", "Cargo bookings, multi-leg coordination, RFQ procurement, customs documentation, dispatch, and tracking.", ["dashboard", "shipments", "rfq:create", "transporters:manage", "customs", "tracking", "customers", "support"]],
    ["FINANCE", "Finance Staff", "Customer invoicing, payment reconciliation, transporter payables, settlements, expenses, and financial reporting.", ["dashboard", "finance:full", "shipments:read", "customers:read", "transporters:read", "reports"]],
    ["CLEARING_AGENT", "Clearing Agent", "Assigned customs clearance cases, declarations, duties/taxes recording, and clearance document uploads.", ["customs:assigned", "documents:customs", "tracking:customs"]],
    ["TRANSPORTER_ADMIN", "Transporter Admin", "Company-scoped RFQ bidding, compliance documents, awarded assignments, own vehicles/drivers, and supplier invoices.", ["portal:transporter"]],
    ["DRIVER", "Driver", "Mobile trip portal for own assigned legs, milestone updates, consent-based GPS sharing, incidents, photos, and POD signature.", ["portal:driver"]],
    ["CUSTOMER", "Customer", "Self-service customer portal for own quotation requests, bookings, tracking, authorized documents, invoices, receipts, and support.", ["portal:customer"]]
  ];
  const insertRole = db.prepare(`INSERT OR IGNORE INTO roles (code, name, description, permissionsJson) VALUES (?, ?, ?, ?)`);
  for (const [code, name, desc, perms] of roleSeeds) {
    insertRole.run(code, name, desc, JSON.stringify(perms));
  }
  seedReferenceCatalogs();
  ensureWorkspacePersonas();
}
function ensureWorkspacePersonas() {
  if (!config.allowDemoWorkspaces) return;
  const internalLockHash = `!workspace-${crypto2.randomBytes(24).toString("hex")}`;
  db.prepare(`
    INSERT OR IGNORE INTO users (
      id, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion
    ) VALUES (?, ?, ?, ?, 'SUPER_ADMIN', NULL, 1, 0, 0)
  `).run("ws-ops-hq", "Bainz Operations HQ", "operations@bainz.local", internalLockHash);
}
function seedReferenceCatalogs() {
  const existingRoutes = db.prepare("SELECT COUNT(*) as c FROM routes").get().c;
  if (existingRoutes === 0) {
    const insertRoute = db.prepare(`
      INSERT INTO routes (id, name, originCity, originCountry, originPortAirport, transitCountries, borderPosts, destCity, destCountry, destPortAirport, defaultMode, distanceKm, estimatedDays, isCrossBorder)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const routeData = [
      ["rt-cn-mba-kla", "China (Guangzhou) \u2192 Mombasa \u2192 Kampala", "Guangzhou", "China", "Nansha Port, Guangzhou", "Kenya", "Mombasa Port / Malaba OSBP", "Kampala", "Uganda", "Kampala ICD (Mukono)", "MULTIMODAL", 9600, 32, 1],
      ["rt-dxb-ebb-kla", "Dubai \u2192 Entebbe \u2192 Kampala (Airfreight)", "Dubai", "UAE", "Dubai International Airport (DXB)", "", "Entebbe Customs Cargo Centre", "Kampala", "Uganda", "Entebbe International Airport (EBB)", "AIR", 3750, 3, 1],
      ["rt-mba-kla", "Mombasa \u2192 Kampala (Northern Corridor)", "Mombasa", "Kenya", "Port of Mombasa (Kilindini)", "Kenya", "Malaba OSBP / Busia", "Kampala", "Uganda", "Kampala Warehouse", "ROAD", 1150, 4, 1],
      ["rt-nbo-kla", "Nairobi \u2192 Kampala", "Nairobi", "Kenya", "Nairobi ICD", "", "Malaba / Busia", "Kampala", "Uganda", "Kampala", "ROAD", 660, 2, 1],
      ["rt-kla-kgl", "Kampala \u2192 Kigali", "Kampala", "Uganda", "", "", "Katuna / Mirama Hills", "Kigali", "Rwanda", "Kigali Logistics Platform", "ROAD", 510, 2, 1],
      ["rt-kla-jba", "Kampala \u2192 Juba", "Kampala", "Uganda", "", "", "Elegu / Nimule", "Juba", "South Sudan", "Juba Depot", "ROAD", 640, 3, 1],
      ["rt-dar-kla", "Dar es Salaam \u2192 Kampala (Central Corridor)", "Dar es Salaam", "Tanzania", "Port of Dar es Salaam", "Tanzania", "Mutukula Border Post", "Kampala", "Uganda", "Kampala", "ROAD", 1480, 5, 1]
    ];
    for (const r of routeData) insertRoute.run(...r);
  }
  const existingGoods = db.prepare("SELECT COUNT(*) as c FROM goods_types").get().c;
  if (existingGoods === 0) {
    const insertGoods = db.prepare(`INSERT INTO goods_types (id, name, description, isHazardous, isPerishable) VALUES (?, ?, ?, ?, ?)`);
    for (const g of [
      ["gt-gen", "General Commercial Merchandise", "Containerized and palletized wholesale & retail goods", 0, 0],
      ["gt-mach", "Industrial & Construction Machinery", "Generators, spare parts, solar kits, and engineering equipment", 0, 0],
      ["gt-elec", "Electronics & Telecom Hardware", "IT hardware, inverters, and communications equipment", 0, 0],
      ["gt-agro", "Agricultural Produce & Coffee", "Export-grade bagged coffee, cocoa, grains, and tea", 0, 1],
      ["gt-pharma", "Medical & Pharmaceutical Supplies", "Temperature-monitored hospital consumables and diagnostics", 0, 1]
    ]) {
      insertGoods.run(...g);
    }
  }
}

// server/supabase.ts
import { createClient } from "@supabase/supabase-js";
import fs3 from "fs";
var SUPABASE_BUCKETS = {
  shipmentDocuments: "shipment-documents",
  transporterDocuments: "transporter-documents",
  podDeliveries: "pod-deliveries",
  companyLogos: "company-logos"
};
var authSettingsCache = null;
var adminClientCache = null;
function readEnv() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, anonKey, serviceRoleKey };
}
function getSupabaseAdminClient() {
  const { url, serviceRoleKey } = readEnv();
  if (!url || !serviceRoleKey) return null;
  const cacheKey = `${url}::${serviceRoleKey.slice(-12)}`;
  if (adminClientCache && adminClientCache.key === cacheKey) {
    return adminClientCache.client;
  }
  const client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
  adminClientCache = { key: cacheKey, client };
  return client;
}
async function fetchSupabaseAuthSettings(force = false) {
  const { url, anonKey, serviceRoleKey } = readEnv();
  const key = anonKey || serviceRoleKey;
  if (!url || !key) {
    return { authReachable: false, emailEnabled: false, googleEnabled: false };
  }
  if (!force && authSettingsCache && authSettingsCache.url === url && authSettingsCache.expiresAt > Date.now()) {
    return {
      authReachable: authSettingsCache.authReachable,
      emailEnabled: authSettingsCache.emailEnabled,
      googleEnabled: authSettingsCache.googleEnabled
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
      signal: controller.signal
    });
    if (!res.ok) {
      return { authReachable: false, emailEnabled: true, googleEnabled: false };
    }
    const data = await res.json();
    const emailEnabled = data.external?.email !== false;
    const googleEnabled = Boolean(data.external?.google);
    authSettingsCache = {
      expiresAt: Date.now() + 6e4,
      url,
      authReachable: true,
      emailEnabled,
      googleEnabled
    };
    return { authReachable: true, emailEnabled, googleEnabled };
  } catch {
    return { authReachable: false, emailEnabled: true, googleEnabled: false };
  } finally {
    clearTimeout(timer);
  }
}
async function getSupabasePublicConfig(forceRefresh = false) {
  const env = readEnv();
  const configured = Boolean(env.url && env.anonKey);
  const backendConfigured = Boolean(env.url && env.serviceRoleKey);
  const settings = configured || backendConfigured ? await fetchSupabaseAuthSettings(forceRefresh) : {
    authReachable: false,
    emailEnabled: false,
    googleEnabled: false
  };
  return {
    configured,
    backendConfigured,
    storageConfigured: backendConfigured,
    url: env.url,
    anonKey: env.anonKey,
    googleEnabled: settings.googleEnabled,
    emailEnabled: settings.emailEnabled,
    buckets: SUPABASE_BUCKETS
  };
}
async function verifySupabaseJwt(accessToken) {
  const { url, anonKey } = readEnv();
  const cleanToken = accessToken.trim();
  if (!cleanToken || cleanToken.length < 20) {
    throw new Error("SUPABASE_INVALID_TOKEN");
  }
  const admin = getSupabaseAdminClient();
  let authUser = null;
  if (admin) {
    const { data, error } = await admin.auth.getUser(cleanToken);
    if (error || !data?.user) {
      throw new Error(error?.message || "SUPABASE_TOKEN_VERIFICATION_FAILED");
    }
    authUser = data.user;
  } else if (url && anonKey) {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${cleanToken}`
      }
    });
    if (!res.ok) {
      throw new Error("SUPABASE_TOKEN_VERIFICATION_FAILED");
    }
    authUser = await res.json();
  } else {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }
  if (!authUser?.id || !authUser.email) {
    throw new Error("SUPABASE_USER_MISSING_EMAIL");
  }
  const meta = authUser.user_metadata || {};
  const appMeta = authUser.app_metadata || {};
  const rawName = typeof meta.full_name === "string" && meta.full_name || typeof meta.name === "string" && meta.name || authUser.email.split("@")[0];
  const providers = Array.isArray(appMeta.providers) ? appMeta.providers.filter((p) => typeof p === "string") : typeof appMeta.provider === "string" ? [appMeta.provider] : ["email"];
  return {
    id: authUser.id,
    email: authUser.email.toLowerCase(),
    name: rawName.trim() || authUser.email.split("@")[0],
    phone: authUser.phone || (typeof meta.phone === "string" ? meta.phone : void 0),
    avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : typeof meta.picture === "string" ? meta.picture : void 0,
    emailConfirmed: Boolean(authUser.email_confirmed_at),
    provider: typeof appMeta.provider === "string" ? appMeta.provider : providers[0] || "email",
    providers
  };
}
var BUCKET_SPECS = [
  {
    name: SUPABASE_BUCKETS.shipmentDocuments,
    public: false,
    fileSizeLimit: 15 * 1024 * 1024,
    allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp"]
  },
  {
    name: SUPABASE_BUCKETS.transporterDocuments,
    public: false,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp"]
  },
  {
    name: SUPABASE_BUCKETS.podDeliveries,
    public: false,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"]
  },
  {
    name: SUPABASE_BUCKETS.companyLogos,
    public: true,
    fileSizeLimit: 2 * 1024 * 1024,
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"]
  }
];
async function ensureSupabaseBuckets() {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      created: [],
      existing: [],
      message: "Cloud storage URL and service credentials are required on the server to manage storage buckets."
    };
  }
  try {
    const { data: listed, error: listErr } = await admin.storage.listBuckets();
    if (listErr) {
      return { ok: false, created: [], existing: [], message: listErr.message };
    }
    const existingSet = new Set((listed || []).map((b) => b.name));
    const created = [];
    const existing = [];
    for (const spec of BUCKET_SPECS) {
      if (existingSet.has(spec.name)) {
        existing.push(spec.name);
        continue;
      }
      const { error: createErr } = await admin.storage.createBucket(spec.name, {
        public: spec.public,
        fileSizeLimit: spec.fileSizeLimit,
        allowedMimeTypes: spec.allowedMimeTypes
      });
      if (createErr && !createErr.message.toLowerCase().includes("already")) {
        throw createErr;
      }
      created.push(spec.name);
    }
    return {
      ok: true,
      created,
      existing,
      message: created.length > 0 ? `Created ${created.length} bucket(s): ${created.join(", ")}.` : `All ${existing.length} Bainz Cargo storage buckets verified.`
    };
  } catch (err) {
    return {
      ok: false,
      created: [],
      existing: [],
      message: err instanceof Error ? err.message : "Unable to ensure cloud storage buckets."
    };
  }
}
async function uploadToSupabaseBucket(params) {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return { uploaded: false, bucket: params.bucket, path: params.storagePath };
  }
  try {
    const payloadBuffer = params.fileBuffer ?? (params.localFilePath ? fs3.readFileSync(params.localFilePath) : null);
    if (!payloadBuffer) {
      return { uploaded: false, bucket: params.bucket, path: params.storagePath };
    }
    const { error } = await admin.storage.from(params.bucket).upload(params.storagePath, payloadBuffer, {
      contentType: params.contentType,
      upsert: true
    });
    if (error) {
      console.warn(`[supabase] Non-blocking bucket upload skipped (${params.bucket}):`, error.message);
      return { uploaded: false, bucket: params.bucket, path: params.storagePath };
    }
    let publicUrl;
    if (params.bucket === SUPABASE_BUCKETS.companyLogos) {
      const { data } = admin.storage.from(params.bucket).getPublicUrl(params.storagePath);
      publicUrl = data.publicUrl;
    }
    return { uploaded: true, bucket: params.bucket, path: params.storagePath, publicUrl };
  } catch (err) {
    console.warn(`[supabase] Bucket upload error (${params.bucket}):`, err instanceof Error ? err.message : err);
    return { uploaded: false, bucket: params.bucket, path: params.storagePath };
  }
}
async function downloadFromSupabaseBucket(bucket, storagePath) {
  const admin = getSupabaseAdminClient();
  if (!admin || !bucket || !storagePath) return null;
  try {
    const { data, error } = await admin.storage.from(bucket).download(storagePath);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}
async function createSupabaseAuthUserIfConfigured(params) {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  try {
    const { data, error } = await admin.auth.admin.createUser({
      email: params.email,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        name: params.name,
        full_name: params.name,
        phone: params.phone || void 0,
        role: params.role,
        companyName: params.companyName || void 0
      }
    });
    if (error) {
      return null;
    }
    return data.user?.id || null;
  } catch {
    return null;
  }
}
async function updateSupabaseAuthUserIfConfigured(params) {
  if (!params.supabaseUserId) return false;
  const admin = getSupabaseAdminClient();
  if (!admin) return false;
  try {
    const attrs = {};
    if (params.email) {
      attrs.email = params.email.toLowerCase();
      attrs.email_confirm = true;
    }
    if (params.password) {
      attrs.password = params.password;
    }
    if (params.isActive !== void 0) {
      attrs.ban_duration = params.isActive ? "none" : "876000h";
    }
    if (params.name || params.phone !== void 0 || params.role) {
      attrs.user_metadata = {
        ...params.name ? { name: params.name, full_name: params.name } : {},
        ...params.phone !== void 0 ? { phone: params.phone || void 0 } : {},
        ...params.role ? { role: params.role } : {}
      };
    }
    if (Object.keys(attrs).length === 0) return false;
    const { error } = await admin.auth.admin.updateUserById(params.supabaseUserId, attrs);
    if (error) {
      console.warn("[supabase] Auth user sync skipped:", error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
function sanitizeMirrorRow(table, row) {
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === void 0) continue;
    if (table === "roles" && k === "permissionsJson" && typeof v === "string") {
      try {
        clean[k] = JSON.parse(v);
        continue;
      } catch {
        clean[k] = [];
        continue;
      }
    }
    if (k === "password") {
      clean[k] = typeof v === "string" && v.startsWith("!") ? v : "!local-bcrypt-managed";
      continue;
    }
    clean[k] = v === "" ? null : v;
  }
  return clean;
}
function getConflictColumn(table) {
  if (table === "schema_meta") return "key";
  if (table === "roles") return "code";
  return "id";
}
async function mirrorRowToSupabase(table, row) {
  if (!row) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    const clean = sanitizeMirrorRow(table, row);
    const { error } = await admin.from(table).upsert(clean, { onConflict: getConflictColumn(table) });
    if (error) {
      console.warn(`[supabase] Non-blocking mirror skipped (${table}):`, error.message);
    }
  } catch (err) {
    console.warn(`[supabase] Mirror error (${table}):`, err instanceof Error ? err.message : err);
  }
}
async function mirrorRowsToSupabase(table, rows) {
  const admin = getSupabaseAdminClient();
  if (!admin) return { ok: false, count: 0, error: "SUPABASE_NOT_CONFIGURED" };
  if (rows.length === 0) return { ok: true, count: 0 };
  const cleanRows = rows.map((r) => sanitizeMirrorRow(table, r));
  const chunkSize = 200;
  for (let i = 0; i < cleanRows.length; i += chunkSize) {
    const chunk = cleanRows.slice(i, i + chunkSize);
    const { error } = await admin.from(table).upsert(chunk, { onConflict: getConflictColumn(table) });
    if (error) {
      return { ok: false, count: i, error: error.message };
    }
  }
  return { ok: true, count: cleanRows.length };
}
var SYNC_TABLE_ORDER = [
  "schema_meta",
  "company_settings",
  "roles",
  "customers",
  "transporters",
  "transporter_documents",
  "clearing_agents",
  "vehicles",
  "drivers",
  "users",
  "routes",
  "goods_types",
  "freight_rates",
  "customer_quotations",
  "shipments",
  "shipment_items",
  "shipment_legs",
  "rfqs",
  "rfq_invitations",
  "transporter_bids",
  "transporter_assignments",
  "customs_cases",
  "shipment_documents",
  "tracking_events",
  "gps_locations",
  "delivery_confirmations",
  "customer_invoices",
  "customer_invoice_items",
  "credit_notes",
  "customer_payments",
  "transporter_invoices",
  "transporter_payments",
  "shipment_expenses",
  "notifications",
  "support_tickets",
  "audit_logs"
];
async function hydrateSqliteFromSupabase(sqliteDb) {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return { ok: false, restoredTables: 0, restoredRows: 0, errors: [{ table: "system", error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }] };
  }
  let restoredTables = 0;
  let restoredRows = 0;
  const errors = [];
  for (const table of SYNC_TABLE_ORDER) {
    try {
      let offset = 0;
      let tableRows = 0;
      while (true) {
        const { data, error } = await admin.from(table).select("*").range(offset, offset + 499);
        if (error) throw error;
        const rows = data || [];
        if (rows.length === 0) break;
        for (const row of rows) {
          const columns = Object.keys(row);
          if (columns.length === 0) continue;
          if (table === "users" && typeof row.email === "string" && typeof row.id === "string") {
            sqliteDb.prepare("DELETE FROM users WHERE lower(email) = lower(?) AND id <> ?").run(row.email, row.id);
          }
          const columnSql = columns.map((column) => `"${column.replace(/"/g, '""')}"`).join(", ");
          const placeholders = columns.map(() => "?").join(", ");
          const values = columns.map((column) => {
            const value = row[column];
            return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
          });
          sqliteDb.prepare(`INSERT OR REPLACE INTO ${table} (${columnSql}) VALUES (${placeholders})`).run(...values);
          tableRows++;
        }
        offset += rows.length;
        if (rows.length < 500) break;
      }
      restoredTables++;
      restoredRows += tableRows;
    } catch (error) {
      errors.push({ table, error: error instanceof Error ? error.message : "Supabase restore failed" });
    }
  }
  return { ok: errors.length === 0, restoredTables, restoredRows, errors };
}
var SYNC_TABLE_GROUPS = [
  ["schema_meta", "company_settings", "roles", "customers", "transporters", "clearing_agents", "routes", "goods_types"],
  ["transporter_documents", "vehicles", "freight_rates", "customer_quotations"],
  ["drivers", "shipments"],
  ["users", "shipment_items", "shipment_legs", "rfqs", "customs_cases", "customer_invoices", "transporter_invoices"],
  ["rfq_invitations", "transporter_bids", "transporter_assignments", "shipment_documents", "tracking_events", "gps_locations", "delivery_confirmations", "customer_invoice_items", "credit_notes", "customer_payments", "transporter_payments", "shipment_expenses"],
  ["notifications", "support_tickets", "audit_logs"]
];
async function syncAllSqliteToSupabase(sqliteDb) {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      syncedTables: 0,
      totalRows: 0,
      errors: [{ table: "system", error: "Cloud database URL and service credentials must be set on the server." }],
      message: "Cloud database service credentials are not configured."
    };
  }
  let syncedTables = 0;
  let totalRows = 0;
  const errors = [];
  for (const group of SYNC_TABLE_GROUPS) {
    const results = await Promise.all(
      group.map(async (table) => {
        try {
          const rows = sqliteDb.prepare(`SELECT * FROM ${table}`).all();
          if (rows.length === 0) {
            return { table, ok: true, count: 0 };
          }
          const res = await mirrorRowsToSupabase(table, rows);
          return { table, ok: res.ok, count: res.count, error: res.error };
        } catch (err) {
          return { table, ok: false, count: 0, error: err instanceof Error ? err.message : "Sync failed" };
        }
      })
    );
    for (const item of results) {
      if (item.ok) {
        syncedTables++;
        totalRows += item.count;
      } else if (item.error) {
        errors.push({ table: item.table, error: item.error });
      }
    }
  }
  const ok = errors.length === 0;
  return {
    ok,
    syncedTables,
    totalRows,
    errors,
    message: ok ? `Synced ${totalRows} records across ${syncedTables} PostgreSQL tables.` : `Synced ${totalRows} records (${syncedTables} tables); ${errors.length} table(s) failed \u2014 verify SQL migrations 001\u2013004 are applied.`
  };
}
async function checkSupabaseBackendHealth() {
  const env = readEnv();
  const configured = Boolean(env.url && env.anonKey);
  const backendConfigured = Boolean(env.url && env.serviceRoleKey);
  if (!configured && !backendConfigured) {
    return {
      configured: false,
      backendConfigured: false,
      storageConfigured: false,
      authReachable: false,
      databaseReachable: false,
      storageReachable: false,
      googleEnabled: false,
      emailEnabled: false,
      url: env.url,
      buckets: BUCKET_SPECS.map((b) => ({ name: b.name, exists: false, public: b.public })),
      needsSqlMigration: true,
      message: "Configure cloud authentication and PostgreSQL environment variables on the server to enable cloud sync and storage."
    };
  }
  const authStatus = await fetchSupabaseAuthSettings(true);
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      configured,
      backendConfigured: false,
      storageConfigured: false,
      authReachable: authStatus.authReachable,
      databaseReachable: false,
      storageReachable: false,
      googleEnabled: authStatus.googleEnabled,
      emailEnabled: authStatus.emailEnabled,
      url: env.url,
      buckets: BUCKET_SPECS.map((b) => ({ name: b.name, exists: false, public: b.public })),
      needsSqlMigration: true,
      message: authStatus.authReachable ? "Cloud authentication reachable; add server service credentials for PostgreSQL sync & storage buckets." : "Unable to reach cloud authentication endpoint."
    };
  }
  let storageReachable = false;
  let bucketReport = BUCKET_SPECS.map((b) => ({ name: b.name, exists: false, public: b.public }));
  try {
    const { data: listed, error } = await admin.storage.listBuckets();
    if (!error && listed) {
      storageReachable = true;
      const map = new Map(listed.map((b) => [b.name, b]));
      bucketReport = BUCKET_SPECS.map((spec) => ({
        name: spec.name,
        exists: map.has(spec.name),
        public: map.get(spec.name)?.public ?? spec.public
      }));
    }
  } catch {
    storageReachable = false;
  }
  let databaseReachable = false;
  let needsSqlMigration = false;
  let tableCounts;
  try {
    const [uRes, sRes, cRes] = await Promise.all([
      admin.from("users").select("id", { count: "exact", head: true }),
      admin.from("shipments").select("id", { count: "exact", head: true }),
      admin.from("customers").select("id", { count: "exact", head: true })
    ]);
    if (uRes.error) {
      needsSqlMigration = uRes.error.message.includes("schema cache") || uRes.error.message.includes("does not exist") || uRes.error.code === "PGRST205";
      databaseReachable = false;
    } else {
      databaseReachable = true;
      tableCounts = {
        users: uRes.count ?? 0,
        shipments: sRes.count ?? 0,
        customers: cRes.count ?? 0
      };
    }
  } catch {
    databaseReachable = false;
  }
  const allBucketsReady = bucketReport.every((b) => b.exists);
  let message = "Cloud Auth, PostgreSQL & 4 Storage buckets connected.";
  if (!databaseReachable && needsSqlMigration) {
    message = "Cloud Auth & Storage connected. Run SQL migrations 001\u2013004 in the database SQL editor to activate PostgreSQL tables & RLS.";
  } else if (!allBucketsReady) {
    message = 'Some cloud storage buckets are missing. Click "Verify Buckets" to initialize them.';
  } else if (!authStatus.googleEnabled) {
    message = "Cloud Auth (Email) & Storage active. Enable Google OAuth in your cloud auth provider settings to allow Google Sign-In.";
  }
  return {
    configured,
    backendConfigured,
    storageConfigured: true,
    authReachable: authStatus.authReachable,
    databaseReachable,
    storageReachable,
    googleEnabled: authStatus.googleEnabled,
    emailEnabled: authStatus.emailEnabled,
    url: env.url,
    buckets: bucketReport,
    tableCounts,
    needsSqlMigration,
    message
  };
}

// server/middleware/auth.ts
import rateLimit from "express-rate-limit";

// server/utils/security.ts
import bcrypt from "bcryptjs";
import crypto3 from "crypto";
import fs4 from "fs";
import jwt from "jsonwebtoken";
async function hashPassword(plain) {
  return bcrypt.hash(plain, 12);
}
async function verifyPassword(plain, hashed) {
  return bcrypt.compare(plain, hashed);
}
function validatePasswordStrength(password) {
  if (password.length < 10) return "Password must be at least 10 characters long.";
  if (!/[A-Z]/.test(password)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Password must include at least one number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Password must include at least one symbol (e.g. !@#$%^&*).";
  return null;
}
function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: "HS256"
  });
}
function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
}
function verifyFileMagicBytes(filePath) {
  try {
    const fd = fs4.openSync(filePath, "r");
    const buf = Buffer.alloc(12);
    fs4.readSync(fd, buf, 0, 12, 0);
    fs4.closeSync(fd);
    if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) {
      return { valid: true, detectedMime: "image/jpeg" };
    }
    if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71) {
      return { valid: true, detectedMime: "image/png" };
    }
    if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
      return { valid: true, detectedMime: "image/webp" };
    }
    if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
      return { valid: true, detectedMime: "application/pdf" };
    }
    return { valid: false };
  } catch {
    return { valid: false };
  }
}
function generateTrackingNumber() {
  const settings = db.prepare("SELECT trackingPrefix FROM company_settings WHERE id = ?").get("default");
  const prefix = (settings?.trackingPrefix || "BCL").replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 6);
  const year = (/* @__PURE__ */ new Date()).getFullYear().toString().slice(-2);
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const checkStmt = db.prepare("SELECT id FROM shipments WHERE trackingNumber = ?");
  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = crypto3.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    const candidate = `${prefix}-${year}-${code}`;
    if (!checkStmt.get(candidate)) return candidate;
  }
  return `${prefix}-${year}-${crypto3.randomBytes(4).toString("hex").toUpperCase()}`;
}
function generateCode(prefix) {
  const year = (/* @__PURE__ */ new Date()).getFullYear().toString().slice(-2);
  const num = crypto3.randomInt(1e4, 99999);
  return `${prefix}-${year}-${num}`;
}
function generateNextInvoiceNumber() {
  const tx = db.transaction(() => {
    const row = db.prepare("SELECT invoicePrefix, nextInvoiceSeq FROM company_settings WHERE id = ?").get("default");
    const prefix = row?.invoicePrefix || "BCL-INV";
    const seq = row?.nextInvoiceSeq || 1001;
    db.prepare(`UPDATE company_settings SET nextInvoiceSeq = ?, updatedAt = datetime('now') WHERE id = 'default'`).run(
      seq + 1
    );
    const year = (/* @__PURE__ */ new Date()).getFullYear();
    return `${prefix}-${year}-${String(seq).padStart(4, "0")}`;
  });
  return tx();
}
function computeUgxAmount(amount, currency, exchangeRate) {
  const cur = (currency || "UGX").toUpperCase();
  const rate = cur === "UGX" ? 1 : Number(exchangeRate && exchangeRate > 0 ? exchangeRate : 1);
  const convertedAmountUgx = Math.round(Number(amount || 0) * rate);
  return {
    currency: cur,
    exchangeRate: rate,
    convertedAmountUgx,
    conversionDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
  };
}
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}
function logAudit(params) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, userId, action, entity, entityId, ipAddress, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId(),
      params.userId ?? null,
      params.action,
      params.entity,
      params.entityId ?? null,
      params.ipAddress ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null
    );
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}
function deriveOverallShipmentStatus(shipmentId) {
  const legs = db.prepare("SELECT status, legSequence FROM shipment_legs WHERE shipmentId = ? ORDER BY legSequence ASC").all(shipmentId);
  if (legs.length === 0) return null;
  if (legs.some((l) => l.status === "EXCEPTION")) return "EXCEPTION_REPORTED";
  if (legs.some((l) => l.status === "DELAYED")) return "DELAYED";
  const allCompleted = legs.every((l) => l.status === "COMPLETED");
  if (allCompleted) return "DELIVERED";
  const customsHold = db.prepare(`SELECT id FROM customs_cases WHERE shipmentId = ? AND status IN ('DOCUMENTS_PENDING','DECLARATION_FILED','BORDER_PROCESSING','INSPECTION_HOLD','DUTIES_ASSESSED') LIMIT 1`).get(shipmentId);
  if (customsHold && legs.some((l) => l.status === "ARRIVED" || l.status === "IN_TRANSIT")) {
    return "CUSTOMS_PROCESSING";
  }
  const lastLeg = legs[legs.length - 1];
  if (lastLeg.status === "IN_TRANSIT" || lastLeg.status === "COLLECTED") {
    return legs.length > 1 ? "OUT_FOR_DELIVERY" : "IN_TRANSIT";
  }
  if (legs.some((l) => l.status === "IN_TRANSIT")) return "IN_TRANSIT";
  if (legs.some((l) => l.status === "COLLECTED")) return "CARGO_COLLECTED";
  if (legs.some((l) => l.status === "ASSIGNED")) return "AWAITING_COLLECTION";
  return "BOOKING_RECEIVED";
}

// server/middleware/auth.ts
function extractToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const match = cookieHeader.split(";").map((s) => s.trim()).find((s) => s.startsWith("bcl_token="));
    if (match) {
      return decodeURIComponent(match.slice("bcl_token=".length));
    }
  }
  return null;
}
function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  try {
    const decoded = verifyToken(token);
    let user = db.prepare(
      `SELECT id, name, email, role, phone, customerId, transporterId, driverId, clearingAgentId,
                isActive, tokenVersion, mustChangePassword
         FROM users WHERE id = ?`
    ).get(decoded.sub);
    if ((!user || !user.isActive) && decoded.email) {
      const canonicalUser = db.prepare(
        `SELECT id, name, email, role, phone, customerId, transporterId, driverId, clearingAgentId,
                  isActive, tokenVersion, mustChangePassword
           FROM users
           WHERE lower(email) = lower(?) AND isActive = 1
           ORDER BY updatedAt DESC
           LIMIT 1`
      ).get(decoded.email);
      if (canonicalUser) user = canonicalUser;
    }
    if (!user || !user.isActive) {
      res.status(401).json({ message: "Account is inactive or no longer exists" });
      return;
    }
    if (user.tokenVersion !== decoded.tokenVersion) {
      res.status(401).json({ message: "Session has been invalidated. Please sign in again." });
      return;
    }
    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      customerId: user.customerId,
      transporterId: user.transporterId,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      mustChangePassword: Boolean(user.mustChangePassword)
    };
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired authentication token" });
  }
}
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ message: "Authentication required" });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ message: "Insufficient permissions for this operation" });
      return;
    }
    next();
  };
}
function canUserAccessShipment(user, shipmentId) {
  if (["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"].includes(user.role)) {
    return true;
  }
  if (user.role === "CUSTOMER") {
    if (!user.customerId) return false;
    const row = db.prepare("SELECT id FROM shipments WHERE id = ? AND customerId = ?").get(shipmentId, user.customerId);
    return Boolean(row);
  }
  if (user.role === "TRANSPORTER_ADMIN") {
    if (!user.transporterId) return false;
    const row = db.prepare(
      `SELECT 1 FROM shipment_legs WHERE shipmentId = ? AND transporterId = ?
         UNION
         SELECT 1 FROM transporter_assignments WHERE shipmentId = ? AND transporterId = ?
         LIMIT 1`
    ).get(shipmentId, user.transporterId, shipmentId, user.transporterId);
    return Boolean(row);
  }
  if (user.role === "DRIVER") {
    if (!user.driverId) return false;
    const row = db.prepare(
      `SELECT 1 FROM shipment_legs WHERE shipmentId = ? AND driverId = ?
         UNION
         SELECT 1 FROM transporter_assignments WHERE shipmentId = ? AND driverId = ?
         LIMIT 1`
    ).get(shipmentId, user.driverId, shipmentId, user.driverId);
    return Boolean(row);
  }
  if (user.role === "CLEARING_AGENT") {
    if (!user.clearingAgentId) return false;
    const row = db.prepare("SELECT 1 FROM customs_cases WHERE shipmentId = ? AND clearingAgentId = ? LIMIT 1").get(shipmentId, user.clearingAgentId);
    return Boolean(row);
  }
  return false;
}
function canUserAccessLeg(user, legId) {
  if (["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(user.role)) return true;
  const leg = db.prepare("SELECT id, shipmentId, transporterId, driverId FROM shipment_legs WHERE id = ?").get(legId);
  if (!leg) return false;
  if (user.role === "TRANSPORTER_ADMIN") return Boolean(user.transporterId && leg.transporterId === user.transporterId);
  if (user.role === "DRIVER") return Boolean(user.driverId && leg.driverId === user.driverId);
  return false;
}
var apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 1500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests. Please try again shortly." }
});
var authLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many authentication attempts. Please try again in 15 minutes." }
});
var publicTrackLimiter = rateLimit({
  windowMs: 5 * 60 * 1e3,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Tracking rate limit reached. Please wait a moment and try again." }
});
var uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Upload rate limit reached. Please try again shortly." }
});

// server/routes/auth.ts
import { Router } from "express";
import crypto4 from "crypto";
import { z } from "zod";

// server/utils/notifications.ts
var ioRef = null;
function bindNotificationSocket(io) {
  ioRef = io;
}
function dispatchNotification(input) {
  try {
    const userIds = new Set(input.recipientUserIds || []);
    if (input.recipientRoles && input.recipientRoles.length > 0) {
      const placeholders = input.recipientRoles.map(() => "?").join(",");
      const rows = db.prepare(`SELECT id FROM users WHERE isActive = 1 AND role IN (${placeholders})`).all(...input.recipientRoles);
      rows.forEach((r) => userIds.add(r.id));
    }
    if (input.customerId) {
      const rows = db.prepare(`SELECT id FROM users WHERE isActive = 1 AND customerId = ?`).all(input.customerId);
      rows.forEach((r) => userIds.add(r.id));
    }
    if (input.transporterId) {
      const rows = db.prepare(`SELECT id FROM users WHERE isActive = 1 AND transporterId = ?`).all(input.transporterId);
      rows.forEach((r) => userIds.add(r.id));
    }
    if (input.driverId) {
      const rows = db.prepare(`SELECT id FROM users WHERE isActive = 1 AND driverId = ?`).all(input.driverId);
      rows.forEach((r) => userIds.add(r.id));
    }
    if (input.clearingAgentId) {
      const rows = db.prepare(`SELECT id FROM users WHERE isActive = 1 AND clearingAgentId = ?`).all(input.clearingAgentId);
      rows.forEach((r) => userIds.add(r.id));
    }
    const externalStatus = {};
    for (const ch of input.requestedExternalChannels || []) {
      if (ch === "EMAIL") {
        externalStatus.EMAIL = config.providers.emailConfigured ? "QUEUED" : "PROVIDER_UNCONFIGURED";
      } else if (ch === "SMS") {
        externalStatus.SMS = config.providers.smsConfigured ? "QUEUED" : "PROVIDER_UNCONFIGURED";
      } else if (ch === "WHATSAPP") {
        externalStatus.WHATSAPP = config.providers.whatsappConfigured ? "QUEUED" : "PROVIDER_UNCONFIGURED";
      }
    }
    const channelSummary = Object.keys(externalStatus).length > 0 ? JSON.stringify(externalStatus) : JSON.stringify({ IN_APP: "DELIVERED" });
    const insertStmt = db.prepare(`
      INSERT INTO notifications (id, userId, eventType, title, message, entityType, entityId, channelStatus, isRead)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);
    for (const uid of userIds) {
      const id = newId();
      insertStmt.run(
        id,
        uid,
        input.eventType,
        input.title,
        input.message,
        input.entityType ?? null,
        input.entityId ?? null,
        channelSummary
      );
      if (ioRef) {
        ioRef.to(`user:${uid}`).emit("notification", {
          id,
          eventType: input.eventType,
          title: input.title,
          message: input.message,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          channelStatus: externalStatus,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
  } catch (err) {
    console.error("Notification dispatch failed:", err);
  }
}

// server/routes/auth.ts
var router = Router();
function getSuperAdminEmails() {
  return /* @__PURE__ */ new Set([
    "anthonykuc8@gmail.com",
    "tonytesla111@gmail.com",
    "arnoldbainz21@gmail.com"
  ]);
}
var setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(10).max(128),
  phone: z.string().trim().max(30).optional().nullable()
});
var registerCustomerSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(7).max(30),
  city: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(80).default("Uganda"),
  address: z.string().trim().max(240).optional().nullable(),
  password: z.string().min(10).max(128)
});
var loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128)
});
var changePasswordSchema = z.object({
  currentPassword: z.string().optional().default(""),
  newPassword: z.string().min(10).max(128)
});
var updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).optional().nullable()
});
function setAuthCookie(res, token) {
  res.cookie("bcl_token", token, {
    httpOnly: true,
    sameSite: config.isProduction ? "none" : "lax",
    secure: config.isProduction,
    partitioned: config.isProduction,
    maxAge: 12 * 60 * 60 * 1e3
  });
}
function queryUserProfile(userId) {
  return db.prepare(
    `SELECT u.id, u.supabaseUserId, u.name, u.email, u.password, u.role, u.phone, u.avatarUrl,
              u.isActive, u.tokenVersion, u.mustChangePassword, u.createdAt,
              u.customerId, u.transporterId, u.driverId, u.clearingAgentId,
              c.companyName as customerName, c.customerCode as customerCode, c.phone as customerPhone,
              c.email as customerEmail, c.city as customerCity, c.country as customerCountry,
              c.address as customerAddress, c.billingCurrency as customerBillingCurrency,
              t.businessName as transporterName, t.phone as transporterPhone, t.email as transporterEmail,
              t.country as transporterCountry, t.operatingRegions as transporterOperatingRegions,
              t.availableRoutes as transporterAvailableRoutes, t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName, ca.phone as clearingAgentPhone, ca.email as clearingAgentEmail,
              ca.country as clearingAgentCountry, ca.borderPosts as clearingAgentBorderPosts,
              ca.licenceNumber as clearingAgentLicenceNumber,
              d.name as driverProfileName, d.phone as driverPhone, d.licenseNo as driverLicenseNo,
              d.licenseExpiry as driverLicenseExpiry, d.status as driverStatus,
              v.registrationNo as driverVehicleReg
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       LEFT JOIN vehicles v ON v.id = d.vehicleId
       WHERE u.id = ?`
  ).get(userId);
}
function toPublicUserPayload(user) {
  return {
    id: user.id,
    supabaseUserId: user.supabaseUserId,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    isActive: Boolean(user.isActive),
    hasLocalPassword: Boolean(user.password && !user.password.startsWith("!")),
    mustChangePassword: Boolean(user.mustChangePassword),
    createdAt: user.createdAt,
    customerId: user.customerId,
    customerName: user.customerName,
    customerCode: user.customerCode,
    customerPhone: user.customerPhone,
    customerEmail: user.customerEmail,
    customerCity: user.customerCity,
    customerCountry: user.customerCountry,
    customerAddress: user.customerAddress,
    customerBillingCurrency: user.customerBillingCurrency,
    transporterId: user.transporterId,
    transporterName: user.transporterName,
    transporterPhone: user.transporterPhone,
    transporterEmail: user.transporterEmail,
    transporterCountry: user.transporterCountry,
    transporterOperatingRegions: user.transporterOperatingRegions,
    transporterAvailableRoutes: user.transporterAvailableRoutes,
    transporterVerificationStatus: user.transporterVerificationStatus,
    driverId: user.driverId,
    driverProfileName: user.driverProfileName,
    driverPhone: user.driverPhone,
    driverLicenseNo: user.driverLicenseNo,
    driverLicenseExpiry: user.driverLicenseExpiry,
    driverStatus: user.driverStatus,
    driverVehicleReg: user.driverVehicleReg,
    clearingAgentId: user.clearingAgentId,
    clearingAgentName: user.clearingAgentName,
    clearingAgentPhone: user.clearingAgentPhone,
    clearingAgentEmail: user.clearingAgentEmail,
    clearingAgentCountry: user.clearingAgentCountry,
    clearingAgentBorderPosts: user.clearingAgentBorderPosts,
    clearingAgentLicenceNumber: user.clearingAgentLicenceNumber
  };
}
router.get("/status", async (_req, res) => {
  const branding = db.prepare("SELECT companyName, logoUrl, defaultCurrency, timezone, dateFormat FROM company_settings WHERE id = ?").get("default");
  const activeAdminCount = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND isActive = 1 AND password NOT LIKE '!workspace-%'`).get().c;
  res.json({
    needsSetup: activeAdminCount === 0,
    allowDemoWorkspaces: config.allowDemoWorkspaces,
    branding,
    providers: config.providers,
    supabase: await getSupabasePublicConfig()
  });
});
router.get("/supabase-status", async (_req, res) => {
  const status = await checkSupabaseBackendHealth();
  res.json(status);
});
router.post("/supabase-buckets/ensure", authenticate, authorize("SUPER_ADMIN"), async (_req, res) => {
  const result = await ensureSupabaseBuckets();
  res.status(result.ok ? 200 : 503).json(result);
});
router.post("/supabase-sync", authenticate, authorize("SUPER_ADMIN"), async (req, res) => {
  const result = await syncAllSqliteToSupabase(db);
  logAudit({
    userId: req.user.id,
    action: "SUPABASE_DATABASE_SYNC",
    entity: "System",
    ipAddress: getClientIp(req),
    metadata: { ok: result.ok, syncedTables: result.syncedTables, totalRows: result.totalRows }
  });
  res.status(result.ok ? 200 : 207).json(result);
});
router.post("/supabase-exchange", authLimiter, async (req, res) => {
  const supabasePub = await getSupabasePublicConfig();
  if (!supabasePub.configured && !supabasePub.backendConfigured) {
    res.status(503).json({
      message: "Cloud authentication is not configured yet on this server."
    });
    return;
  }
  const parsed = z.object({
    accessToken: z.string().trim().min(20),
    companyName: z.string().trim().min(2).max(160).optional(),
    phone: z.string().trim().min(7).max(30).optional(),
    city: z.string().trim().max(100).optional(),
    country: z.string().trim().max(80).optional()
  }).safeParse(req.body || {});
  if (!parsed.success) {
    res.status(401).json({ message: "Valid cloud access token is required." });
    return;
  }
  let sbUser;
  try {
    sbUser = await verifySupabaseJwt(parsed.data.accessToken);
  } catch {
    res.status(401).json({ message: "Invalid or expired cloud session token." });
    return;
  }
  const existing = db.prepare("SELECT id, supabaseUserId FROM users WHERE supabaseUserId = ? OR lower(email) = lower(?)").get(sbUser.id, sbUser.email);
  let targetUserId = existing?.id;
  const normalizedSbEmail = (sbUser.email || "").trim().toLowerCase();
  const isAuthorizedSuperAdmin = getSuperAdminEmails().has(normalizedSbEmail);
  if (existing && isAuthorizedSuperAdmin) {
    db.prepare(`UPDATE users SET role = 'SUPER_ADMIN', isActive = 1, updatedAt = datetime('now') WHERE id = ?`).run(existing.id);
    void mirrorRowToSupabase(
      "users",
      db.prepare("SELECT * FROM users WHERE id = ?").get(existing.id)
    );
  }
  if (existing && (!existing.supabaseUserId || existing.supabaseUserId !== sbUser.id)) {
    db.prepare(`UPDATE users SET supabaseUserId = ?, avatarUrl = COALESCE(?, avatarUrl), updatedAt = datetime('now') WHERE id = ?`).run(
      sbUser.id,
      sbUser.avatarUrl || null,
      existing.id
    );
    void mirrorRowToSupabase(
      "users",
      db.prepare("SELECT * FROM users WHERE id = ?").get(existing.id)
    );
  }
  if (!targetUserId) {
    const assignAdmin = isAuthorizedSuperAdmin;
    targetUserId = newId();
    const internalHash = `!supabase-${sbUser.provider}-${crypto4.randomBytes(12).toString("hex")}`;
    if (assignAdmin) {
      db.prepare(`
        INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, avatarUrl, isActive, mustChangePassword, tokenVersion)
        VALUES (?, ?, ?, ?, ?, 'SUPER_ADMIN', ?, ?, 1, 0, 0)
      `).run(
        targetUserId,
        sbUser.id,
        sbUser.name,
        sbUser.email,
        internalHash,
        parsed.data.phone || sbUser.phone || null,
        sbUser.avatarUrl || null
      );
      void mirrorRowToSupabase(
        "users",
        db.prepare("SELECT * FROM users WHERE id = ?").get(targetUserId)
      );
    } else {
      const customerId = newId();
      const orgName = parsed.data.companyName || `${sbUser.name} Logistics`;
      const phone = parsed.data.phone || sbUser.phone || null;
      const customerCode = generateNextCustomerCode();
      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO customers (id, customerCode, companyName, contactPerson, phone, email, city, country, billingCurrency)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UGX')
        `).run(customerId, customerCode, orgName, sbUser.name, phone, sbUser.email, parsed.data.city || null, parsed.data.country || "Uganda");
        db.prepare(`
          INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, avatarUrl, customerId, isActive, mustChangePassword, tokenVersion)
          VALUES (?, ?, ?, ?, ?, 'CUSTOMER', ?, ?, ?, 1, 0, 0)
        `).run(
          targetUserId,
          sbUser.id,
          sbUser.name,
          sbUser.email,
          internalHash,
          phone,
          sbUser.avatarUrl || null,
          customerId
        );
      });
      tx();
      void mirrorRowToSupabase(
        "customers",
        db.prepare("SELECT * FROM customers WHERE id = ?").get(customerId)
      );
      void mirrorRowToSupabase(
        "users",
        db.prepare("SELECT * FROM users WHERE id = ?").get(targetUserId)
      );
    }
  }
  const user = queryUserProfile(targetUserId);
  if (!user || !user.isActive) {
    res.status(403).json({ message: "Your account is deactivated. Contact Bainz administration." });
    return;
  }
  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId
  });
  setAuthCookie(res, token);
  logAudit({
    userId: user.id,
    action: "SUPABASE_LOGIN_SUCCESS",
    entity: "User",
    entityId: user.id,
    ipAddress: getClientIp(req),
    metadata: { supabaseUserId: sbUser.id, provider: sbUser.provider, role: user.role }
  });
  res.json({
    token,
    supabaseUser: sbUser,
    user: toPublicUserPayload(user)
  });
});
router.post("/public-session", authLimiter, (_req, res) => {
  res.status(410).json({ message: "Public operations access does not require a session. Please sign in with an authorized account for private tools." });
});
router.get("/workspaces", (_req, res) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: "Workspace switching is disabled in production mode." });
    return;
  }
  const rows = db.prepare(
    `SELECT u.id, u.name, u.role, u.customerId, u.transporterId, u.driverId, u.clearingAgentId,
              c.companyName as customerName,
              t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName,
              d.name as driverProfileName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       WHERE u.isActive = 1
       ORDER BY CASE u.role
         WHEN 'SUPER_ADMIN' THEN 0
         WHEN 'OPERATIONS' THEN 1
         WHEN 'MANAGEMENT' THEN 2
         WHEN 'FINANCE' THEN 3
         WHEN 'CUSTOMER' THEN 4
         WHEN 'TRANSPORTER_ADMIN' THEN 5
         WHEN 'CLEARING_AGENT' THEN 6
         WHEN 'DRIVER' THEN 7
         ELSE 8
       END, u.name ASC`
  ).all();
  res.json({ data: rows });
});
router.post("/switch-workspace", (req, res) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: "Workspace switching is disabled in production mode." });
    return;
  }
  const parsed = z.object({
    userId: z.string().min(1).optional(),
    role: z.string().min(1).optional()
  }).safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ message: "Workspace userId or role is required." });
    return;
  }
  let targetId = parsed.data.userId;
  if (!targetId && parsed.data.role) {
    const byRole = db.prepare("SELECT id FROM users WHERE role = ? AND isActive = 1 ORDER BY createdAt ASC LIMIT 1").get(parsed.data.role);
    targetId = byRole?.id;
  }
  if (!targetId) {
    const fallback = db.prepare(`SELECT id FROM users WHERE isActive = 1 ORDER BY CASE WHEN role = 'SUPER_ADMIN' THEN 0 ELSE 1 END, createdAt ASC LIMIT 1`).get();
    targetId = fallback?.id;
  }
  const user = targetId ? queryUserProfile(targetId) : void 0;
  if (!user || !user.isActive) {
    res.status(404).json({ message: "Selected workspace is unavailable or inactive." });
    return;
  }
  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId
  });
  setAuthCookie(res, token);
  logAudit({
    userId: user.id,
    action: "WORKSPACE_SWITCHED",
    entity: "User",
    entityId: user.id,
    ipAddress: getClientIp(req),
    metadata: { role: user.role }
  });
  res.json({
    token,
    user: toPublicUserPayload(user)
  });
});
router.post("/quick-customer", authLimiter, (req, res) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: "Instant workspace creation is disabled in production mode." });
    return;
  }
  const parsed = z.object({
    companyName: z.string().trim().min(2).max(160),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30),
    email: z.string().trim().email().toLowerCase().optional().or(z.literal("")),
    city: z.string().trim().max(100).optional().nullable(),
    country: z.string().trim().max(80).default("Uganda"),
    address: z.string().trim().max(240).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please provide company name, contact name, and phone number." });
    return;
  }
  const d = parsed.data;
  const customerId = newId();
  const userId = newId();
  const email = d.email || `customer-${customerId.slice(0, 8)}@bainz-workspace.local`;
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    res.status(409).json({ message: "A workspace user with this email already exists." });
    return;
  }
  const internalLock = `!workspace-${Date.now()}-${customerId}`;
  const customerCode = generateNextCustomerCode();
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customers (id, customerCode, companyName, contactPerson, phone, email, address, city, country, billingCurrency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UGX')
    `).run(customerId, customerCode, d.companyName, d.name, d.phone, d.email || null, d.address || null, d.city || null, d.country || "Uganda");
    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, customerId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, 'CUSTOMER', ?, ?, 1, 0, 0)
    `).run(userId, d.name, email, internalLock, d.phone, customerId);
  });
  tx();
  const token = signToken({
    sub: userId,
    email,
    role: "CUSTOMER",
    tokenVersion: 0,
    customerId
  });
  setAuthCookie(res, token);
  logAudit({ userId, action: "QUICK_CUSTOMER_ONBOARD", entity: "Customer", entityId: customerId, ipAddress: getClientIp(req), metadata: { companyName: d.companyName } });
  res.status(201).json({
    token,
    user: {
      id: userId,
      name: d.name,
      email,
      role: "CUSTOMER",
      phone: d.phone,
      customerId,
      customerName: d.companyName
    }
  });
});
router.post("/quick-transporter", authLimiter, (req, res) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: "Instant workspace creation is disabled in production mode." });
    return;
  }
  const parsed = z.object({
    businessName: z.string().trim().min(2).max(160),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30),
    country: z.string().trim().max(80).default("Uganda"),
    operatingRegions: z.string().trim().max(240).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please provide business name, contact name, and phone number." });
    return;
  }
  const d = parsed.data;
  const transporterId = newId();
  const userId = newId();
  const email = `transporter-${transporterId.slice(0, 8)}@bainz-workspace.local`;
  const internalLock = `!workspace-${Date.now()}-${transporterId}`;
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transporters (id, businessName, contactPerson, phone, country, operatingRegions, verificationStatus)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION')
    `).run(transporterId, d.businessName, d.name, d.phone, d.country || "Uganda", d.operatingRegions || null);
    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, transporterId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, 'TRANSPORTER_ADMIN', ?, ?, 1, 0, 0)
    `).run(userId, d.name, email, internalLock, d.phone, transporterId);
  });
  tx();
  const token = signToken({
    sub: userId,
    email,
    role: "TRANSPORTER_ADMIN",
    tokenVersion: 0,
    transporterId
  });
  setAuthCookie(res, token);
  logAudit({ userId, action: "QUICK_TRANSPORTER_ONBOARD", entity: "Transporter", entityId: transporterId, ipAddress: getClientIp(req), metadata: { businessName: d.businessName } });
  res.status(201).json({
    token,
    user: {
      id: userId,
      name: d.name,
      email,
      role: "TRANSPORTER_ADMIN",
      phone: d.phone,
      transporterId,
      transporterName: d.businessName,
      transporterVerificationStatus: "PENDING_VERIFICATION"
    }
  });
});
router.post("/quick-agency", authLimiter, (req, res) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: "Instant workspace creation is disabled in production mode." });
    return;
  }
  const parsed = z.object({
    companyName: z.string().trim().min(2).max(160),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30),
    country: z.string().trim().max(80).default("Uganda"),
    borderPosts: z.string().trim().max(240).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please provide agency name, contact name, and phone number." });
    return;
  }
  const d = parsed.data;
  const clearingAgentId = newId();
  const userId = newId();
  const email = `agency-${clearingAgentId.slice(0, 8)}@bainz-workspace.local`;
  const internalLock = `!workspace-${Date.now()}-${clearingAgentId}`;
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO clearing_agents (id, companyName, contactPerson, phone, country, borderPosts)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(clearingAgentId, d.companyName, d.name, d.phone, d.country || "Uganda", d.borderPosts || null);
    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, clearingAgentId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, 'CLEARING_AGENT', ?, ?, 1, 0, 0)
    `).run(userId, d.name, email, internalLock, d.phone, clearingAgentId);
  });
  tx();
  const token = signToken({
    sub: userId,
    email,
    role: "CLEARING_AGENT",
    tokenVersion: 0,
    clearingAgentId
  });
  setAuthCookie(res, token);
  logAudit({ userId, action: "QUICK_AGENCY_ONBOARD", entity: "ClearingAgent", entityId: clearingAgentId, ipAddress: getClientIp(req), metadata: { companyName: d.companyName } });
  res.status(201).json({
    token,
    user: {
      id: userId,
      name: d.name,
      email,
      role: "CLEARING_AGENT",
      phone: d.phone,
      clearingAgentId,
      clearingAgentName: d.companyName
    }
  });
});
router.post("/setup", authLimiter, async (req, res) => {
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please provide valid administrator details.", errors: parsed.error.flatten() });
    return;
  }
  if (!getSuperAdminEmails().has(parsed.data.email.trim().toLowerCase())) {
    res.status(403).json({ message: "This email address is not authorized for initial Super Administrator setup." });
    return;
  }
  const activeAdminCount = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND isActive = 1 AND password NOT LIKE '!workspace-%'`).get().c;
  if (activeAdminCount > 0) {
    res.status(403).json({ message: "Initial setup is complete. Sign in with your authorized administrator account." });
    return;
  }
  const pwErr = validatePasswordStrength(parsed.data.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }
  const id = newId();
  const hashed = await hashPassword(parsed.data.password);
  const supabaseUserId = await createSupabaseAuthUserIfConfigured({
    email: parsed.data.email,
    password: parsed.data.password,
    name: parsed.data.name,
    phone: parsed.data.phone || null,
    role: "SUPER_ADMIN"
  });
  db.prepare(`
    INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion)
    VALUES (?, ?, ?, ?, ?, 'SUPER_ADMIN', ?, 1, 0, 0)
  `).run(id, supabaseUserId, parsed.data.name, parsed.data.email, hashed, parsed.data.phone || null);
  void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(id));
  logAudit({
    userId: id,
    action: "INITIAL_SUPER_ADMIN_SETUP",
    entity: "User",
    entityId: id,
    ipAddress: getClientIp(req),
    metadata: { email: parsed.data.email }
  });
  const token = signToken({ sub: id, email: parsed.data.email, role: "SUPER_ADMIN", tokenVersion: 0 });
  setAuthCookie(res, token);
  const createdAdmin = queryUserProfile(id);
  res.status(201).json({
    token,
    user: createdAdmin ? toPublicUserPayload(createdAdmin) : { id, supabaseUserId, name: parsed.data.name, email: parsed.data.email, role: "SUPER_ADMIN", phone: parsed.data.phone || null, hasLocalPassword: true }
  });
});
router.post("/register-customer", authLimiter, async (req, res) => {
  const parsed = registerCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please complete all required registration fields.", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const pwErr = validatePasswordStrength(d.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(d.email);
  if (existing) {
    res.status(409).json({ message: "An account with this email already exists. Please sign in instead." });
    return;
  }
  const customerId = newId();
  const userId = newId();
  const hashed = await hashPassword(d.password);
  const supabaseUserId = await createSupabaseAuthUserIfConfigured({
    email: d.email,
    password: d.password,
    name: d.name,
    phone: d.phone,
    role: "CUSTOMER",
    companyName: d.companyName
  });
  const customerCode = generateNextCustomerCode();
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customers (id, customerCode, companyName, contactPerson, phone, email, address, city, country, billingCurrency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UGX')
    `).run(customerId, customerCode, d.companyName, d.name, d.phone, d.email, d.address || null, d.city || null, d.country || "Uganda");
    db.prepare(`
      INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, customerId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, ?, 'CUSTOMER', ?, ?, 1, 0, 0)
    `).run(userId, supabaseUserId, d.name, d.email, hashed, d.phone, customerId);
  });
  tx();
  void mirrorRowToSupabase("customers", db.prepare("SELECT * FROM customers WHERE id = ?").get(customerId));
  void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(userId));
  logAudit({
    userId,
    action: "CUSTOMER_SELF_REGISTER",
    entity: "Customer",
    entityId: customerId,
    ipAddress: getClientIp(req),
    metadata: { companyName: d.companyName, email: d.email }
  });
  dispatchNotification({
    eventType: "BOOKING_CONFIRMATION",
    title: "New Customer Registered",
    message: `${d.companyName} (${d.name}) registered on the Customer Portal.`,
    entityType: "Customer",
    entityId: customerId,
    recipientRoles: ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"]
  });
  const token = signToken({
    sub: userId,
    email: d.email,
    role: "CUSTOMER",
    tokenVersion: 0,
    customerId
  });
  setAuthCookie(res, token);
  const createdCustomerUser = queryUserProfile(userId);
  res.status(201).json({
    token,
    user: createdCustomerUser ? toPublicUserPayload(createdCustomerUser) : {
      id: userId,
      supabaseUserId,
      name: d.name,
      email: d.email,
      role: "CUSTOMER",
      phone: d.phone,
      customerId,
      customerName: d.companyName,
      hasLocalPassword: true
    }
  });
});
router.post("/login", authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Valid email and password are required." });
    return;
  }
  const { email, password } = parsed.data;
  const user = db.prepare(
    `SELECT u.*, c.companyName as customerName, t.businessName as transporterName,
              t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName, d.name as driverProfileName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       WHERE lower(u.email) = lower(?)`
  ).get(email);
  if (!user) {
    res.status(401).json({ message: "Invalid email or password." });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({ message: "Your account has been deactivated. Contact Bainz administration." });
    return;
  }
  if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
    res.status(423).json({ message: "Account temporarily locked after repeated failed attempts. Try again in 15 minutes." });
    return;
  }
  const ok = await verifyPassword(password, user.password);
  if (!ok) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1e3).toISOString() : null;
    db.prepare(`UPDATE users SET failedLoginAttempts = ?, lockedUntil = ?, updatedAt = datetime('now') WHERE id = ?`).run(
      attempts,
      lockedUntil,
      user.id
    );
    logAudit({ userId: user.id, action: "LOGIN_FAILED", entity: "User", entityId: user.id, ipAddress: getClientIp(req), metadata: { attempts } });
    res.status(401).json({ message: "Invalid email or password." });
    return;
  }
  db.prepare(`UPDATE users SET failedLoginAttempts = 0, lockedUntil = NULL, updatedAt = datetime('now') WHERE id = ?`).run(user.id);
  if (getSuperAdminEmails().has(user.email.trim().toLowerCase())) {
    db.prepare(`UPDATE users SET role = 'SUPER_ADMIN', isActive = 1, updatedAt = datetime('now') WHERE id = ?`).run(user.id);
    user.role = "SUPER_ADMIN";
    void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(user.id));
  }
  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId
  });
  setAuthCookie(res, token);
  logAudit({ userId: user.id, action: "LOGIN_SUCCESS", entity: "User", entityId: user.id, ipAddress: getClientIp(req), metadata: { role: user.role } });
  const hydrated = queryUserProfile(user.id);
  res.json({
    token,
    user: hydrated ? toPublicUserPayload(hydrated) : {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      customerId: user.customerId,
      customerName: user.customerName,
      transporterId: user.transporterId,
      transporterName: user.transporterName,
      transporterVerificationStatus: user.transporterVerificationStatus,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      clearingAgentName: user.clearingAgentName,
      hasLocalPassword: Boolean(user.password && !user.password.startsWith("!")),
      mustChangePassword: Boolean(user.mustChangePassword)
    }
  });
});
router.post("/logout", authenticate, (req, res) => {
  res.clearCookie("bcl_token", {
    httpOnly: true,
    sameSite: config.isProduction ? "none" : "lax",
    secure: config.isProduction,
    partitioned: config.isProduction
  });
  logAudit({ userId: req.user?.id, action: "LOGOUT", entity: "User", entityId: req.user?.id, ipAddress: getClientIp(req) });
  res.json({ message: "Signed out successfully" });
});
router.get("/me", authenticate, (req, res) => {
  const account = db.prepare("SELECT id, email, role FROM users WHERE id = ?").get(req.user.id);
  if (account && getSuperAdminEmails().has(account.email.trim().toLowerCase()) && account.role !== "SUPER_ADMIN") {
    db.prepare(`UPDATE users SET role = 'SUPER_ADMIN', isActive = 1, updatedAt = datetime('now') WHERE id = ?`).run(account.id);
    void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(account.id));
  }
  const row = queryUserProfile(req.user.id);
  if (!row) {
    res.status(404).json({ message: "Account not found." });
    return;
  }
  res.json(toPublicUserPayload(row));
});
router.patch("/me", authenticate, (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please enter a valid full name (at least 2 characters) and optional phone number.", errors: parsed.error.flatten() });
    return;
  }
  const existing = db.prepare("SELECT id, supabaseUserId, name, phone FROM users WHERE id = ?").get(req.user.id);
  if (!existing) {
    res.status(404).json({ message: "Account not found." });
    return;
  }
  const nextPhone = parsed.data.phone === void 0 ? existing.phone : parsed.data.phone?.trim() || null;
  db.prepare(`UPDATE users SET name = ?, phone = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    parsed.data.name,
    nextPhone,
    req.user.id
  );
  if (existing.supabaseUserId) {
    void updateSupabaseAuthUserIfConfigured({
      supabaseUserId: existing.supabaseUserId,
      name: parsed.data.name
    });
  }
  void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id));
  logAudit({
    userId: req.user.id,
    action: "PROFILE_UPDATED",
    entity: "User",
    entityId: req.user.id,
    ipAddress: getClientIp(req),
    metadata: { name: parsed.data.name, phone: nextPhone }
  });
  const updated = queryUserProfile(req.user.id);
  res.json(updated ? toPublicUserPayload(updated) : { id: req.user.id, name: parsed.data.name, phone: nextPhone });
});
router.post("/change-password", authenticate, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Please provide a valid new password (minimum 10 characters)." });
    return;
  }
  const pwErr = validatePasswordStrength(parsed.data.newPassword);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  const hasLocalPassword = Boolean(user.password && !user.password.startsWith("!"));
  if (hasLocalPassword) {
    if (!parsed.data.currentPassword) {
      res.status(400).json({ message: "Please enter your current password." });
      return;
    }
    const match = await verifyPassword(parsed.data.currentPassword, user.password);
    if (!match) {
      res.status(400).json({ message: "Current password is incorrect." });
      return;
    }
  }
  const nextVersion = (user.tokenVersion || 0) + 1;
  const hashed = await hashPassword(parsed.data.newPassword);
  db.prepare(`UPDATE users SET password = ?, mustChangePassword = 0, tokenVersion = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    hashed,
    nextVersion,
    user.id
  );
  void updateSupabaseAuthUserIfConfigured({
    supabaseUserId: user.supabaseUserId,
    password: parsed.data.newPassword
  });
  void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(user.id));
  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: nextVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId
  });
  setAuthCookie(res, token);
  logAudit({ userId: user.id, action: "PASSWORD_CHANGED", entity: "User", entityId: user.id, ipAddress: getClientIp(req) });
  res.json({ message: hasLocalPassword ? "Password updated successfully." : "Local password set successfully.", token, hasLocalPassword: true });
});
var auth_default = router;

// server/routes/customs.ts
import { Router as Router2 } from "express";
import { z as z2 } from "zod";
var router2 = Router2();
router2.get("/cases", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CLEARING_AGENT", "CUSTOMER"), (req, res) => {
  const { status } = req.query;
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "CLEARING_AGENT") {
    conditions.push("cc.clearingAgentId = ?");
    params.push(req.user.clearingAgentId || "");
  } else if (req.user.role === "CUSTOMER") {
    conditions.push("s.customerId = ?");
    params.push(req.user.customerId || "");
  }
  if (status) {
    conditions.push("cc.status = ?");
    params.push(status);
  }
  const cases = db.prepare(
    `SELECT cc.*, s.trackingNumber, s.shipmentNumber, s.originCity, s.originCountry, s.destCity, s.destCountry,
              s.cargoDescription, s.waybillOrBlNo, c.companyName as customerName,
              ca.companyName as clearingAgentName, ca.phone as clearingAgentPhone,
              (SELECT COUNT(*) FROM shipment_documents sd WHERE sd.customsCaseId = cc.id OR sd.shipmentId = cc.shipmentId) as docCount
       FROM customs_cases cc
       JOIN shipments s ON s.id = cc.shipmentId
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN clearing_agents ca ON ca.id = cc.clearingAgentId
       WHERE ${conditions.join(" AND ")}
       ORDER BY CASE WHEN cc.status = 'CLEARED' THEN 1 ELSE 0 END, cc.createdAt DESC`
  ).all(...params);
  const in30Days = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const expiringShipmentDocs = ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "CLEARING_AGENT"].includes(req.user.role) ? db.prepare(
    `SELECT sd.id, sd.title, sd.docType, sd.expiryDate, s.trackingNumber, s.id as shipmentId, 'SHIPMENT_DOCUMENT' as source
           FROM shipment_documents sd
           JOIN shipments s ON s.id = sd.shipmentId
           WHERE sd.expiryDate IS NOT NULL AND sd.expiryDate <= ?
           ORDER BY sd.expiryDate ASC`
  ).all(in30Days) : [];
  const expiringTransporterDocs = ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(req.user.role) ? db.prepare(
    `SELECT td.id, td.title, td.docType, td.expiryDate, t.businessName as entityName, t.id as transporterId, 'TRANSPORTER_DOCUMENT' as source
           FROM transporter_documents td
           JOIN transporters t ON t.id = td.transporterId
           WHERE td.expiryDate IS NOT NULL AND td.expiryDate <= ?
           ORDER BY td.expiryDate ASC`
  ).all(in30Days) : [];
  const expiringVehicles = ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(req.user.role) ? db.prepare(
    `SELECT v.id, v.registrationNo, v.insuranceExpiry, v.fitnessExpiry, v.comesaPermitExpiry, t.businessName as transporterName
           FROM vehicles v
           JOIN transporters t ON t.id = v.transporterId
           WHERE v.isActive = 1 AND (
             (v.insuranceExpiry IS NOT NULL AND v.insuranceExpiry <= ?) OR
             (v.fitnessExpiry IS NOT NULL AND v.fitnessExpiry <= ?) OR
             (v.comesaPermitExpiry IS NOT NULL AND v.comesaPermitExpiry <= ?)
           )`
  ).all(in30Days, in30Days, in30Days) : [];
  res.json({
    data: cases,
    expiryAlerts: {
      shipmentDocuments: expiringShipmentDocs,
      transporterDocuments: expiringTransporterDocs,
      vehicles: expiringVehicles
    }
  });
});
router2.post("/cases", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "CLEARING_AGENT"), (req, res) => {
  const parsed = z2.object({
    shipmentId: z2.string().min(1),
    clearingAgentId: z2.string().optional().nullable(),
    clearanceLocation: z2.string().trim().min(2).max(160),
    borderPostOrPort: z2.string().trim().max(140).optional().nullable(),
    declarationRef: z2.string().trim().max(100).optional().nullable(),
    regimeType: z2.enum(["IMPORT", "EXPORT", "TRANSIT", "WAREHOUSING"]).default("IMPORT"),
    dutiesTaxesAmount: z2.coerce.number().min(0).default(0),
    clearingFeeAmount: z2.coerce.number().min(0).default(0),
    currency: z2.enum(CURRENCIES).default("UGX"),
    exchangeRate: z2.coerce.number().positive().default(1),
    status: z2.enum(CUSTOMS_STATUSES).default("DOCUMENTS_PENDING"),
    inspectionRequired: z2.boolean().default(false),
    notes: z2.string().trim().max(600).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid customs clearance case details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM shipments WHERE id = ?").get(d.shipmentId)) {
    res.status(404).json({ message: "Shipment not found." });
    return;
  }
  const agentId = req.user.role === "CLEARING_AGENT" ? req.user.clearingAgentId : d.clearingAgentId;
  if (agentId && !db.prepare("SELECT id FROM clearing_agents WHERE id = ?").get(agentId)) {
    res.status(404).json({ message: "Selected clearing agent not found." });
    return;
  }
  const total = d.dutiesTaxesAmount + d.clearingFeeAmount;
  const fx = computeUgxAmount(total, d.currency, d.exchangeRate);
  const id = newId();
  const caseNumber = generateCode("BCL-CUS");
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customs_cases (
        id, caseNumber, shipmentId, clearingAgentId, clearanceLocation, borderPostOrPort, declarationRef,
        regimeType, dutiesTaxesAmount, clearingFeeAmount, currency, exchangeRate, convertedTotalUgx, conversionDate,
        status, inspectionRequired, submittedAt, notes, updatedById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      caseNumber,
      d.shipmentId,
      agentId || null,
      d.clearanceLocation,
      d.borderPostOrPort || null,
      d.declarationRef || null,
      d.regimeType,
      d.dutiesTaxesAmount,
      d.clearingFeeAmount,
      fx.currency,
      fx.exchangeRate,
      fx.convertedAmountUgx,
      fx.conversionDate,
      d.status,
      d.inspectionRequired ? 1 : 0,
      d.status !== "DOCUMENTS_PENDING" ? (/* @__PURE__ */ new Date()).toISOString() : null,
      d.notes || null,
      req.user.id
    );
    if (d.clearingFeeAmount > 0) {
      const feeFx = computeUgxAmount(d.clearingFeeAmount, d.currency, d.exchangeRate);
      db.prepare(`
        INSERT INTO shipment_expenses (id, shipmentId, clearingAgentId, customsCaseId, category, description, amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate, expenseDate, recordedById)
        VALUES (?, ?, ?, ?, 'CLEARING_AGENT', ?, ?, 0, 'ACCRUED', ?, ?, ?, ?, ?, ?)
      `).run(
        newId(),
        d.shipmentId,
        agentId || null,
        id,
        `Clearing agent fee \u2014 ${caseNumber} (${d.clearanceLocation})`,
        d.clearingFeeAmount,
        feeFx.currency,
        feeFx.exchangeRate,
        feeFx.convertedAmountUgx,
        feeFx.conversionDate,
        (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
        req.user.id
      );
    }
    if (d.dutiesTaxesAmount > 0) {
      const dutyFx = computeUgxAmount(d.dutiesTaxesAmount, d.currency, d.exchangeRate);
      db.prepare(`
        INSERT INTO shipment_expenses (id, shipmentId, clearingAgentId, customsCaseId, category, description, amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate, expenseDate, recordedById)
        VALUES (?, ?, ?, ?, 'CUSTOMS_DUTIES', ?, ?, 0, 'ACCRUED', ?, ?, ?, ?, ?, ?)
      `).run(
        newId(),
        d.shipmentId,
        agentId || null,
        id,
        `Customs duties & taxes \u2014 ${d.declarationRef || caseNumber}`,
        d.dutiesTaxesAmount,
        dutyFx.currency,
        dutyFx.exchangeRate,
        dutyFx.convertedAmountUgx,
        dutyFx.conversionDate,
        (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
        req.user.id
      );
    }
  });
  tx();
  if (agentId) {
    dispatchNotification({
      eventType: "BORDER_PROCESSING",
      title: `Customs Case Assigned: ${caseNumber}`,
      message: `Clearance at ${d.clearanceLocation} (${d.regimeType}).`,
      entityType: "CustomsCase",
      entityId: id,
      clearingAgentId: agentId
    });
  }
  const createdCase = db.prepare("SELECT * FROM customs_cases WHERE id = ?").get(id);
  const createdExpenses = db.prepare("SELECT * FROM shipment_expenses WHERE customsCaseId = ?").all(id);
  void mirrorRowToSupabase("customs_cases", createdCase);
  if (createdExpenses.length > 0) void mirrorRowsToSupabase("shipment_expenses", createdExpenses);
  logAudit({ userId: req.user.id, action: "CREATE_CUSTOMS_CASE", entity: "CustomsCase", entityId: id, ipAddress: getClientIp(req), metadata: { caseNumber, clearanceLocation: d.clearanceLocation } });
  res.status(201).json(createdCase);
});
router2.patch("/cases/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "CLEARING_AGENT"), (req, res) => {
  const existing = db.prepare("SELECT * FROM customs_cases WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Customs case not found" });
    return;
  }
  if (req.user.role === "CLEARING_AGENT" && existing.clearingAgentId !== req.user.clearingAgentId) {
    res.status(403).json({ message: "You may only update customs cases assigned to your agency." });
    return;
  }
  const parsed = z2.object({
    clearingAgentId: z2.string().optional().nullable(),
    clearanceLocation: z2.string().trim().min(2).max(160).optional(),
    borderPostOrPort: z2.string().trim().max(140).optional().nullable(),
    declarationRef: z2.string().trim().max(100).optional().nullable(),
    dutiesTaxesAmount: z2.coerce.number().min(0).optional(),
    clearingFeeAmount: z2.coerce.number().min(0).optional(),
    status: z2.enum(CUSTOMS_STATUSES).optional(),
    inspectionRequired: z2.boolean().optional(),
    inspectionNotes: z2.string().trim().max(600).optional().nullable(),
    notes: z2.string().trim().max(600).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid customs update" });
    return;
  }
  const d = parsed.data;
  if (d.clearingAgentId && !db.prepare("SELECT id FROM clearing_agents WHERE id = ?").get(d.clearingAgentId)) {
    res.status(404).json({ message: "Selected clearing agent not found." });
    return;
  }
  const duties = d.dutiesTaxesAmount ?? existing.dutiesTaxesAmount;
  const fee = d.clearingFeeAmount ?? existing.clearingFeeAmount;
  const effectiveAgentId = d.clearingAgentId !== void 0 ? d.clearingAgentId || null : existing.clearingAgentId;
  const effectiveLocation = d.clearanceLocation !== void 0 ? d.clearanceLocation : existing.clearanceLocation;
  const effectiveBorderPost = d.borderPostOrPort !== void 0 ? d.borderPostOrPort || null : existing.borderPostOrPort;
  const effectiveDeclRef = d.declarationRef !== void 0 ? d.declarationRef || null : existing.declarationRef;
  const effectiveInspectionReq = d.inspectionRequired !== void 0 ? d.inspectionRequired ? 1 : 0 : existing.inspectionRequired;
  const effectiveInspectionNotes = d.inspectionNotes !== void 0 ? d.inspectionNotes || null : existing.inspectionNotes;
  const effectiveNotes = d.notes !== void 0 ? d.notes || null : existing.notes;
  const fx = computeUgxAmount(duties + fee, existing.currency, existing.exchangeRate);
  const nextStatus = d.status || existing.status;
  const clearedAt = nextStatus === "CLEARED" ? existing.clearedAt || (/* @__PURE__ */ new Date()).toISOString() : null;
  const submittedAt = existing.submittedAt || (nextStatus === "DECLARATION_FILED" || nextStatus === "BORDER_PROCESSING" ? (/* @__PURE__ */ new Date()).toISOString() : null);
  const syncExpense = (category, amount, desc) => {
    const expFx = computeUgxAmount(amount, existing.currency, existing.exchangeRate);
    const existingExp = db.prepare("SELECT id, paidAmount FROM shipment_expenses WHERE customsCaseId = ? AND category = ? LIMIT 1").get(existing.id, category);
    if (existingExp) {
      const paymentStatus = existingExp.paidAmount >= amount && amount > 0 ? "PAID" : existingExp.paidAmount > 0 ? "PARTIALLY_PAID" : "ACCRUED";
      db.prepare(`
        UPDATE shipment_expenses
        SET clearingAgentId = ?, amount = ?, convertedAmountUgx = ?, paymentStatus = ?, description = ?, updatedAt = datetime('now')
        WHERE id = ?
      `).run(effectiveAgentId || null, amount, expFx.convertedAmountUgx, paymentStatus, desc, existingExp.id);
    } else if (amount > 0) {
      db.prepare(`
        INSERT INTO shipment_expenses (id, shipmentId, clearingAgentId, customsCaseId, category, description, amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate, expenseDate, recordedById)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ACCRUED', ?, ?, ?, ?, ?, ?)
      `).run(
        newId(),
        existing.shipmentId,
        effectiveAgentId || null,
        existing.id,
        category,
        desc,
        amount,
        expFx.currency,
        expFx.exchangeRate,
        expFx.convertedAmountUgx,
        expFx.conversionDate,
        (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
        req.user.id
      );
    }
  };
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE customs_cases
      SET clearingAgentId = ?,
          clearanceLocation = ?,
          borderPostOrPort = ?,
          declarationRef = ?,
          dutiesTaxesAmount = ?,
          clearingFeeAmount = ?,
          convertedTotalUgx = ?,
          status = ?,
          inspectionRequired = ?,
          inspectionNotes = ?,
          notes = ?,
          submittedAt = ?,
          clearedAt = ?,
          updatedById = ?,
          updatedAt = datetime('now')
      WHERE id = ?
    `).run(
      effectiveAgentId,
      effectiveLocation,
      effectiveBorderPost,
      effectiveDeclRef,
      duties,
      fee,
      fx.convertedAmountUgx,
      nextStatus,
      effectiveInspectionReq,
      effectiveInspectionNotes,
      effectiveNotes,
      submittedAt,
      clearedAt,
      req.user.id,
      existing.id
    );
    if (d.clearingFeeAmount !== void 0 || d.clearingAgentId !== void 0 || d.clearanceLocation !== void 0) {
      syncExpense("CLEARING_AGENT", fee, `Clearing agent fee \u2014 ${existing.caseNumber} (${effectiveLocation})`);
    }
    if (d.dutiesTaxesAmount !== void 0 || d.declarationRef !== void 0) {
      syncExpense("CUSTOMS_DUTIES", duties, `Customs duties & taxes \u2014 ${effectiveDeclRef || existing.caseNumber}`);
    }
  });
  tx();
  if (d.status && d.status !== existing.status) {
    const shp = db.prepare("SELECT trackingNumber, customerId FROM shipments WHERE id = ?").get(existing.shipmentId);
    const trackStatus = d.status === "INSPECTION_HOLD" ? "DELAYED" : d.status === "CLEARED" ? "DISPATCHED" : "CUSTOMS_PROCESSING";
    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, status, location, isIncident, notes, isPublic, recordedById)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      newId(),
      existing.shipmentId,
      trackStatus,
      effectiveLocation,
      d.status === "INSPECTION_HOLD" ? 1 : 0,
      `Customs case ${existing.caseNumber}: ${d.status.replace(/_/g, " ")}${effectiveDeclRef ? ` (Ref: ${effectiveDeclRef})` : ""}.`,
      req.user.id
    );
    if (d.status === "BORDER_PROCESSING" || d.status === "CLEARED" || d.status === "INSPECTION_HOLD") {
      dispatchNotification({
        eventType: d.status === "CLEARED" ? "CUSTOMS_CLEARANCE" : "BORDER_PROCESSING",
        title: `Customs Update (${shp.trackingNumber}): ${d.status.replace(/_/g, " ")}`,
        message: `${effectiveLocation}${effectiveDeclRef ? ` \xB7 Declaration ${effectiveDeclRef}` : ""}`,
        entityType: "Shipment",
        entityId: existing.shipmentId,
        customerId: shp.customerId,
        recipientRoles: ["OPERATIONS", "MANAGEMENT"],
        requestedExternalChannels: ["EMAIL"]
      });
    }
  }
  const updatedCase = db.prepare("SELECT * FROM customs_cases WHERE id = ?").get(existing.id);
  const updatedExpenses = db.prepare("SELECT * FROM shipment_expenses WHERE customsCaseId = ?").all(existing.id);
  void mirrorRowToSupabase("customs_cases", updatedCase);
  if (updatedExpenses.length > 0) void mirrorRowsToSupabase("shipment_expenses", updatedExpenses);
  if (d.status && d.status !== existing.status) {
    const latestEvent = db.prepare("SELECT * FROM tracking_events WHERE shipmentId = ? ORDER BY createdAt DESC LIMIT 1").get(existing.shipmentId);
    if (latestEvent) void mirrorRowToSupabase("tracking_events", latestEvent);
  }
  logAudit({ userId: req.user.id, action: "UPDATE_CUSTOMS_CASE", entity: "CustomsCase", entityId: existing.id, ipAddress: getClientIp(req), metadata: d });
  res.json(updatedCase);
});
var customs_default = router2;

// server/routes/finance.ts
import { Router as Router3 } from "express";
import { z as z3 } from "zod";
var router3 = Router3();
router3.get("/analytics/public-dashboard", (_req, res) => {
  const summary = db.prepare(
    `SELECT
      COUNT(*) AS totalShipments,
      COALESCE(SUM(CASE WHEN status NOT IN ('DELIVERED', 'CANCELLED') THEN 1 ELSE 0 END), 0) AS activeShipments,
      COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS deliveredShipments,
      COALESCE(SUM(CASE WHEN status IN ('DELAYED', 'EXCEPTION_REPORTED') THEN 1 ELSE 0 END), 0) AS delayedShipments
     FROM shipments`
  ).get();
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
  res.json({ summary });
});
var createCustomerInvoiceSchema = z3.object({
  shipmentId: z3.string().min(1),
  customerId: z3.string().min(1),
  vatRate: z3.coerce.number().min(0).max(50).default(0),
  currency: z3.enum(CURRENCIES).default("UGX"),
  exchangeRate: z3.coerce.number().positive().default(1),
  invoiceDate: z3.string().min(4),
  dueDate: z3.string().optional().nullable(),
  notes: z3.string().trim().max(1e3).optional().nullable(),
  items: z3.array(
    z3.object({
      description: z3.string().trim().min(2).max(240),
      quantity: z3.coerce.number().positive().default(1),
      unitPrice: z3.coerce.number().min(0)
    })
  ).min(1, "Add at least one invoice line item.")
});
router3.get("/customer-invoices", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS", "CUSTOMER"), (req, res) => {
  const { status, search } = req.query;
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "CUSTOMER") {
    conditions.push("i.customerId = ?");
    params.push(req.user.customerId || "");
  }
  if (status) {
    conditions.push("i.status = ?");
    params.push(status);
  }
  if (search) {
    conditions.push("(i.invoiceNumber LIKE ? OR s.trackingNumber LIKE ? OR c.companyName LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const invoices = db.prepare(
    `SELECT i.*, s.shipmentNumber, s.trackingNumber, s.originCity, s.originCountry, s.destCity, s.destCountry, s.waybillOrBlNo,
              c.companyName as customerName, c.address as customerAddress, c.phone as customerPhone, c.email as customerEmail, c.tin as customerTin
       FROM customer_invoices i
       JOIN shipments s ON s.id = i.shipmentId
       JOIN customers c ON c.id = i.customerId
       WHERE ${conditions.join(" AND ")}
       ORDER BY i.createdAt DESC`
  ).all(...params);
  const enriched = invoices.map((inv) => ({
    ...inv,
    items: db.prepare("SELECT * FROM customer_invoice_items WHERE invoiceId = ?").all(inv.id),
    creditNotes: db.prepare("SELECT * FROM credit_notes WHERE invoiceId = ? ORDER BY issuedAt DESC").all(inv.id)
  }));
  res.json({ data: enriched });
});
router3.post("/customer-invoices", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = createCustomerInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid customer invoice payload", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const shp = db.prepare("SELECT id, customerId FROM shipments WHERE id = ?").get(d.shipmentId);
  if (!shp) {
    res.status(404).json({ message: "Shipment not found." });
    return;
  }
  if (!db.prepare("SELECT id FROM customers WHERE id = ?").get(d.customerId)) {
    res.status(404).json({ message: "Customer not found." });
    return;
  }
  if (shp.customerId !== d.customerId) {
    res.status(422).json({ message: "Selected customer does not match the shipment owner." });
    return;
  }
  const subtotal = d.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const vatAmount = Math.round(subtotal * d.vatRate / 100);
  const totalAmount = subtotal + vatAmount;
  if (totalAmount <= 0) {
    res.status(422).json({ message: "Invoice total must be greater than zero." });
    return;
  }
  const fx = computeUgxAmount(totalAmount, d.currency, d.exchangeRate);
  const id = newId();
  const invoiceNumber = generateNextInvoiceNumber();
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customer_invoices (
        id, invoiceNumber, shipmentId, customerId, subtotal, vatRate, vatAmount, creditNotesTotal,
        totalAmount, paidAmount, balanceDue, currency, exchangeRate, convertedTotalUgx, conversionDate,
        status, invoiceDate, dueDate, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?)
    `).run(
      id,
      invoiceNumber,
      d.shipmentId,
      d.customerId,
      subtotal,
      d.vatRate,
      vatAmount,
      totalAmount,
      totalAmount,
      fx.currency,
      fx.exchangeRate,
      fx.convertedAmountUgx,
      fx.conversionDate,
      d.invoiceDate,
      d.dueDate || null,
      d.notes || null,
      req.user.id
    );
    const itemStmt = db.prepare(`
      INSERT INTO customer_invoice_items (id, invoiceId, description, quantity, unitPrice, lineTotal)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const it of d.items) {
      itemStmt.run(newId(), id, it.description, it.quantity, it.unitPrice, it.quantity * it.unitPrice);
    }
  });
  tx();
  dispatchNotification({
    eventType: "INVOICE_CREATED",
    title: `Invoice Issued: ${invoiceNumber}`,
    message: `Amount due: ${fx.currency} ${totalAmount.toLocaleString()}.`,
    entityType: "CustomerInvoice",
    entityId: id,
    customerId: d.customerId,
    requestedExternalChannels: ["EMAIL"]
  });
  const createdInvoice = db.prepare("SELECT * FROM customer_invoices WHERE id = ?").get(id);
  const createdItems = db.prepare("SELECT * FROM customer_invoice_items WHERE invoiceId = ?").all(id);
  void mirrorRowToSupabase("customer_invoices", createdInvoice);
  if (createdItems.length > 0) void mirrorRowsToSupabase("customer_invoice_items", createdItems);
  logAudit({ userId: req.user.id, action: "CREATE_CUSTOMER_INVOICE", entity: "CustomerInvoice", entityId: id, ipAddress: getClientIp(req), metadata: { invoiceNumber, totalAmount, currency: fx.currency, exchangeRate: fx.exchangeRate } });
  res.status(201).json(createdInvoice);
});
router3.post("/customer-invoices/:id/credit-note", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = z3.object({
    amount: z3.coerce.number().positive(),
    reason: z3.string().trim().min(4).max(400)
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Valid credit amount and reason are required." });
    return;
  }
  const inv = db.prepare("SELECT * FROM customer_invoices WHERE id = ?").get(req.params.id);
  if (!inv || inv.status === "CANCELLED") {
    res.status(404).json({ message: "Active invoice not found" });
    return;
  }
  if (parsed.data.amount > Number(inv.balanceDue || 0) + 0.01) {
    res.status(422).json({
      message: `Credit note (${parsed.data.amount.toLocaleString()} ${inv.currency}) cannot exceed remaining invoice balance (${Number(inv.balanceDue).toLocaleString()} ${inv.currency}).`
    });
    return;
  }
  const cnId = newId();
  const cnNumber = generateCode("BCL-CN");
  const fx = computeUgxAmount(parsed.data.amount, inv.currency, inv.exchangeRate);
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO credit_notes (id, creditNoteNumber, invoiceId, amount, currency, exchangeRate, convertedAmountUgx, reason, issuedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(cnId, cnNumber, inv.id, parsed.data.amount, inv.currency, inv.exchangeRate, fx.convertedAmountUgx, parsed.data.reason, req.user.id);
    const newCreditTotal = Number(inv.creditNotesTotal || 0) + parsed.data.amount;
    const netReceivable = Math.max(0, Number(inv.totalAmount) - newCreditTotal);
    const newBalance = Math.max(0, netReceivable - Number(inv.paidAmount));
    const nextStatus = newBalance <= 0 ? "PAID" : inv.paidAmount > 0 ? "PARTIALLY_PAID" : "ISSUED";
    db.prepare(`
      UPDATE customer_invoices SET creditNotesTotal = ?, balanceDue = ?, status = ?, updatedAt = datetime('now') WHERE id = ?
    `).run(newCreditTotal, newBalance, nextStatus, inv.id);
  });
  tx();
  const createdCn = db.prepare("SELECT * FROM credit_notes WHERE id = ?").get(cnId);
  void mirrorRowToSupabase("credit_notes", createdCn);
  void mirrorRowToSupabase("customer_invoices", db.prepare("SELECT * FROM customer_invoices WHERE id = ?").get(inv.id));
  logAudit({ userId: req.user.id, action: "ISSUE_CREDIT_NOTE", entity: "CreditNote", entityId: cnId, ipAddress: getClientIp(req), metadata: { invoiceId: inv.id, amount: parsed.data.amount } });
  res.status(201).json(createdCn);
});
router3.get("/customer-payments", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS", "CUSTOMER"), (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "CUSTOMER") {
    conditions.push("i.customerId = ?");
    params.push(req.user.customerId || "");
  }
  const rows = db.prepare(
    `SELECT p.*, i.invoiceNumber, i.totalAmount as invoiceTotal, i.balanceDue as invoiceBalance,
              c.companyName as customerName, u.name as recordedByName
       FROM customer_payments p
       JOIN customer_invoices i ON i.id = p.invoiceId
       JOIN customers c ON c.id = i.customerId
       LEFT JOIN users u ON u.id = p.recordedById
       WHERE ${conditions.join(" AND ")}
       ORDER BY p.paymentDate DESC, p.createdAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router3.post("/customer-payments", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = z3.object({
    invoiceId: z3.string().min(1),
    amount: z3.coerce.number().positive(),
    currency: z3.enum(CURRENCIES).default("UGX"),
    exchangeRate: z3.coerce.number().positive().default(1),
    paymentMethod: z3.enum(PAYMENT_METHODS),
    referenceNumber: z3.string().trim().max(120).optional().nullable(),
    payerName: z3.string().trim().max(120).optional().nullable(),
    payerPhone: z3.string().trim().max(40).optional().nullable(),
    paymentDate: z3.string().min(4),
    notes: z3.string().trim().max(500).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid payment record", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const inv = db.prepare("SELECT id, invoiceNumber, customerId, totalAmount, creditNotesTotal, paidAmount, balanceDue, status, currency FROM customer_invoices WHERE id = ?").get(d.invoiceId);
  if (!inv || inv.status === "CANCELLED") {
    res.status(404).json({ message: "Active customer invoice not found." });
    return;
  }
  if (d.currency !== inv.currency) {
    res.status(422).json({
      message: `Payment currency (${d.currency}) must match invoice currency (${inv.currency}).`
    });
    return;
  }
  if (d.amount > Number(inv.balanceDue || 0) + 0.01) {
    res.status(422).json({
      message: `Payment exceeds remaining balance due (${Number(inv.balanceDue).toLocaleString()} ${inv.currency}).`
    });
    return;
  }
  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const paymentId = newId();
  const receiptNumber = generateCode("BCL-RCP");
  try {
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO customer_payments (
          id, receiptNumber, invoiceId, amount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          paymentMethod, referenceNumber, payerName, payerPhone, paymentDate, reconciliationStatus, notes, recordedById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECORDED', ?, ?)
      `).run(
        paymentId,
        receiptNumber,
        inv.id,
        d.amount,
        fx.currency,
        fx.exchangeRate,
        fx.convertedAmountUgx,
        fx.conversionDate,
        d.paymentMethod,
        d.referenceNumber || null,
        d.payerName || null,
        d.payerPhone || null,
        d.paymentDate,
        d.notes || null,
        req.user.id
      );
      const paidSum = db.prepare("SELECT COALESCE(SUM(amount), 0) as s FROM customer_payments WHERE invoiceId = ?").get(inv.id).s;
      const netTotal = Math.max(0, Number(inv.totalAmount) - Number(inv.creditNotesTotal || 0));
      const newBalance = Math.max(0, netTotal - paidSum);
      const nextStatus = newBalance <= 0.01 ? "PAID" : "PARTIALLY_PAID";
      db.prepare(`
        UPDATE customer_invoices
        SET paidAmount = ?, balanceDue = ?, status = ?, paidDate = CASE WHEN ? = 'PAID' THEN ? ELSE paidDate END, updatedAt = datetime('now')
        WHERE id = ?
      `).run(paidSum, newBalance, nextStatus, nextStatus, d.paymentDate, inv.id);
    });
    tx();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("UNIQUE")) {
      res.status(409).json({ message: "Duplicate payment reference detected for this invoice and payment method." });
      return;
    }
    throw err;
  }
  dispatchNotification({
    eventType: "PAYMENT_CONFIRMED",
    title: `Payment Receipt ${receiptNumber}`,
    message: `Received ${fx.currency} ${d.amount.toLocaleString()} against ${inv.invoiceNumber}.`,
    entityType: "CustomerInvoice",
    entityId: inv.id,
    customerId: inv.customerId,
    requestedExternalChannels: ["EMAIL"]
  });
  const createdPayment = db.prepare("SELECT * FROM customer_payments WHERE id = ?").get(paymentId);
  void mirrorRowToSupabase("customer_payments", createdPayment);
  void mirrorRowToSupabase("customer_invoices", db.prepare("SELECT * FROM customer_invoices WHERE id = ?").get(inv.id));
  logAudit({ userId: req.user.id, action: "RECORD_CUSTOMER_PAYMENT", entity: "CustomerPayment", entityId: paymentId, ipAddress: getClientIp(req), metadata: { receiptNumber, amount: d.amount, method: d.paymentMethod, ref: d.referenceNumber } });
  res.status(201).json(createdPayment);
});
router3.patch("/customer-payments/:id/reconcile", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = z3.object({ reconciliationStatus: z3.enum(["RECORDED", "RECONCILED", "FLAGGED"]) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid reconciliation status" });
    return;
  }
  if (!db.prepare("SELECT id FROM customer_payments WHERE id = ?").get(req.params.id)) {
    res.status(404).json({ message: "Customer payment record not found" });
    return;
  }
  db.prepare("UPDATE customer_payments SET reconciliationStatus = ? WHERE id = ?").run(parsed.data.reconciliationStatus, req.params.id);
  const reconciledPayment = db.prepare("SELECT * FROM customer_payments WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("customer_payments", reconciledPayment);
  logAudit({ userId: req.user.id, action: "RECONCILE_CUSTOMER_PAYMENT", entity: "CustomerPayment", entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(reconciledPayment);
});
router3.get("/transporter-invoices", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push("ti.transporterId = ?");
    params.push(req.user.transporterId || "");
  }
  const rows = db.prepare(
    `SELECT ti.*, t.businessName as transporterName, t.bankName, t.bankAccountNo, t.mobileMoneyProvider, t.mobileMoneyNumber,
              s.trackingNumber, s.originCity, s.destCity, ta.assignmentNumber, ta.agreedAmount as contractedAmount,
              u.name as approvedByName
       FROM transporter_invoices ti
       JOIN transporters t ON t.id = ti.transporterId
       JOIN shipments s ON s.id = ti.shipmentId
       LEFT JOIN transporter_assignments ta ON ta.id = ti.assignmentId
       LEFT JOIN users u ON u.id = ti.approvedById
       WHERE ${conditions.join(" AND ")}
       ORDER BY ti.createdAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router3.post("/transporter-invoices", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const parsed = z3.object({
    supplierInvoiceNo: z3.string().trim().min(2).max(80),
    shipmentId: z3.string().min(1),
    assignmentId: z3.string().optional().nullable(),
    transporterId: z3.string().optional(),
    amount: z3.coerce.number().positive(),
    currency: z3.enum(CURRENCIES).default("UGX"),
    exchangeRate: z3.coerce.number().positive().default(1),
    invoiceDate: z3.string().min(4),
    dueDate: z3.string().optional().nullable(),
    notes: z3.string().trim().max(600).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid transporter invoice details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const transporterId = req.user.role === "TRANSPORTER_ADMIN" ? req.user.transporterId : d.transporterId;
  if (!transporterId) {
    res.status(422).json({ message: "Transporter is required." });
    return;
  }
  if (!db.prepare("SELECT id FROM shipments WHERE id = ?").get(d.shipmentId)) {
    res.status(404).json({ message: "Shipment not found." });
    return;
  }
  if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(transporterId)) {
    res.status(404).json({ message: "Transporter not found." });
    return;
  }
  if (d.assignmentId) {
    const asg = db.prepare("SELECT id, shipmentId, transporterId FROM transporter_assignments WHERE id = ?").get(d.assignmentId);
    if (!asg || asg.shipmentId !== d.shipmentId || asg.transporterId !== transporterId) {
      res.status(422).json({ message: "Selected assignment does not match the shipment and transporter." });
      return;
    }
  }
  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const id = newId();
  const initialStatus = ["SUPER_ADMIN", "MANAGEMENT", "FINANCE"].includes(req.user.role) ? "APPROVED" : "PENDING_APPROVAL";
  try {
    db.prepare(`
      INSERT INTO transporter_invoices (
        id, supplierInvoiceNo, shipmentId, assignmentId, transporterId, amount, paidAmount, balanceDue,
        currency, exchangeRate, convertedAmountUgx, conversionDate, status, invoiceDate, dueDate,
        approvedById, approvedAt, notes, submittedById
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      d.supplierInvoiceNo,
      d.shipmentId,
      d.assignmentId || null,
      transporterId,
      d.amount,
      d.amount,
      fx.currency,
      fx.exchangeRate,
      fx.convertedAmountUgx,
      fx.conversionDate,
      initialStatus,
      d.invoiceDate,
      d.dueDate || null,
      initialStatus === "APPROVED" ? req.user.id : null,
      initialStatus === "APPROVED" ? (/* @__PURE__ */ new Date()).toISOString() : null,
      d.notes || null,
      req.user.id
    );
  } catch {
    res.status(409).json({ message: "Duplicate supplier invoice number for this transporter." });
    return;
  }
  const createdTinv = db.prepare("SELECT * FROM transporter_invoices WHERE id = ?").get(id);
  void mirrorRowToSupabase("transporter_invoices", createdTinv);
  logAudit({ userId: req.user.id, action: "CREATE_TRANSPORTER_INVOICE", entity: "TransporterInvoice", entityId: id, ipAddress: getClientIp(req), metadata: { supplierInvoiceNo: d.supplierInvoiceNo, amount: d.amount } });
  res.status(201).json(createdTinv);
});
router3.patch("/transporter-invoices/:id/approve", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = z3.object({ status: z3.enum(["APPROVED", "DISPUTED", "CANCELLED"]) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid status" });
    return;
  }
  const existing = db.prepare("SELECT id, status, paidAmount FROM transporter_invoices WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Transporter invoice not found" });
    return;
  }
  if ((existing.status === "PAID" || existing.status === "PARTIALLY_PAID" || Number(existing.paidAmount || 0) > 0) && parsed.data.status !== "APPROVED") {
    res.status(409).json({ message: `Cannot mark a paid or partially settled transporter invoice as ${parsed.data.status}.` });
    return;
  }
  db.prepare(`
    UPDATE transporter_invoices
    SET status = ?, approvedById = ?, approvedAt = datetime('now'), updatedAt = datetime('now')
    WHERE id = ?
  `).run(parsed.data.status, req.user.id, req.params.id);
  const approvedTinv = db.prepare("SELECT * FROM transporter_invoices WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("transporter_invoices", approvedTinv);
  logAudit({ userId: req.user.id, action: "APPROVE_TRANSPORTER_INVOICE", entity: "TransporterInvoice", entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(approvedTinv);
});
router3.get("/transporter-payments", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "TRANSPORTER_ADMIN"), (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push("ti.transporterId = ?");
    params.push(req.user.transporterId || "");
  }
  const rows = db.prepare(
    `SELECT tp.*, ti.supplierInvoiceNo, t.businessName as transporterName, s.trackingNumber, u.name as recordedByName
       FROM transporter_payments tp
       JOIN transporter_invoices ti ON ti.id = tp.transporterInvoiceId
       JOIN transporters t ON t.id = ti.transporterId
       JOIN shipments s ON s.id = ti.shipmentId
       LEFT JOIN users u ON u.id = tp.recordedById
       WHERE ${conditions.join(" AND ")}
       ORDER BY tp.paymentDate DESC, tp.createdAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router3.post("/transporter-payments", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = z3.object({
    transporterInvoiceId: z3.string().min(1),
    amount: z3.coerce.number().positive(),
    currency: z3.enum(CURRENCIES).default("UGX"),
    exchangeRate: z3.coerce.number().positive().default(1),
    paymentMethod: z3.enum(PAYMENT_METHODS),
    referenceNumber: z3.string().trim().max(120).optional().nullable(),
    paymentDate: z3.string().min(4),
    notes: z3.string().trim().max(500).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid transporter settlement payload", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const tinv = db.prepare("SELECT * FROM transporter_invoices WHERE id = ?").get(d.transporterInvoiceId);
  if (!tinv) {
    res.status(404).json({ message: "Transporter invoice not found." });
    return;
  }
  if (tinv.status === "PENDING_APPROVAL") {
    res.status(400).json({ message: "Approve this transporter invoice before recording a settlement payout." });
    return;
  }
  if (tinv.status === "CANCELLED") {
    res.status(400).json({ message: "Cannot settle a cancelled supplier invoice." });
    return;
  }
  if (d.currency !== tinv.currency) {
    res.status(422).json({
      message: `Settlement currency (${d.currency}) must match supplier invoice currency (${tinv.currency}).`
    });
    return;
  }
  if (d.amount > Number(tinv.balanceDue || 0) + 0.01) {
    res.status(422).json({
      message: `Settlement payout exceeds remaining balance due (${Number(tinv.balanceDue).toLocaleString()} ${tinv.currency}).`
    });
    return;
  }
  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const payId = newId();
  const voucherNumber = generateCode("BCL-PAY");
  try {
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO transporter_payments (
          id, voucherNumber, transporterInvoiceId, amount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          paymentMethod, referenceNumber, paymentDate, reconciliationStatus, notes, recordedById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECONCILED', ?, ?)
      `).run(
        payId,
        voucherNumber,
        tinv.id,
        d.amount,
        fx.currency,
        fx.exchangeRate,
        fx.convertedAmountUgx,
        fx.conversionDate,
        d.paymentMethod,
        d.referenceNumber || null,
        d.paymentDate,
        d.notes || null,
        req.user.id
      );
      const paidSum = db.prepare("SELECT COALESCE(SUM(amount), 0) as s FROM transporter_payments WHERE transporterInvoiceId = ?").get(tinv.id).s;
      const newBalance = Math.max(0, Number(tinv.amount) - paidSum);
      const nextStatus = newBalance <= 0.01 ? "PAID" : "PARTIALLY_PAID";
      db.prepare(`
        UPDATE transporter_invoices SET paidAmount = ?, balanceDue = ?, status = ?, updatedAt = datetime('now') WHERE id = ?
      `).run(paidSum, newBalance, nextStatus, tinv.id);
    });
    tx();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("UNIQUE")) {
      res.status(409).json({ message: "Duplicate payout reference detected for this transporter invoice." });
      return;
    }
    throw err;
  }
  dispatchNotification({
    eventType: "PAYMENT_CONFIRMED",
    title: `Settlement Voucher Issued: ${voucherNumber}`,
    message: `Paid ${fx.currency} ${d.amount.toLocaleString()} for invoice ${tinv.supplierInvoiceNo}.`,
    entityType: "TransporterInvoice",
    entityId: tinv.id,
    transporterId: tinv.transporterId
  });
  const createdPayout = db.prepare("SELECT * FROM transporter_payments WHERE id = ?").get(payId);
  void mirrorRowToSupabase("transporter_payments", createdPayout);
  void mirrorRowToSupabase("transporter_invoices", db.prepare("SELECT * FROM transporter_invoices WHERE id = ?").get(tinv.id));
  logAudit({ userId: req.user.id, action: "RECORD_TRANSPORTER_PAYMENT", entity: "TransporterPayment", entityId: payId, ipAddress: getClientIp(req), metadata: { voucherNumber, amount: d.amount } });
  res.status(201).json(createdPayout);
});
router3.get("/expenses", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS"), (req, res) => {
  const { category, shipmentId } = req.query;
  const conditions = ["1 = 1"];
  const params = [];
  if (category) {
    conditions.push("e.category = ?");
    params.push(category);
  }
  if (shipmentId) {
    conditions.push("e.shipmentId = ?");
    params.push(shipmentId);
  }
  const rows = db.prepare(
    `SELECT e.*, s.trackingNumber, s.originCity, s.destCity, ca.companyName as clearingAgentName, u.name as recordedByName
       FROM shipment_expenses e
       JOIN shipments s ON s.id = e.shipmentId
       LEFT JOIN clearing_agents ca ON ca.id = e.clearingAgentId
       LEFT JOIN users u ON u.id = e.recordedById
       WHERE ${conditions.join(" AND ")}
       ORDER BY e.expenseDate DESC, e.createdAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router3.post("/expenses", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS"), (req, res) => {
  const parsed = z3.object({
    shipmentId: z3.string().min(1),
    clearingAgentId: z3.string().optional().nullable(),
    customsCaseId: z3.string().optional().nullable(),
    category: z3.enum(EXPENSE_CATEGORIES),
    vendorName: z3.string().trim().max(160).optional().nullable(),
    description: z3.string().trim().min(2).max(400),
    amount: z3.coerce.number().positive(),
    paidAmount: z3.coerce.number().min(0).default(0),
    currency: z3.enum(CURRENCIES).default("UGX"),
    exchangeRate: z3.coerce.number().positive().default(1),
    paymentMethod: z3.enum(PAYMENT_METHODS).optional().nullable(),
    referenceNumber: z3.string().trim().max(120).optional().nullable(),
    expenseDate: z3.string().min(4)
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid shipment expense", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM shipments WHERE id = ?").get(d.shipmentId)) {
    res.status(404).json({ message: "Shipment not found." });
    return;
  }
  if (d.clearingAgentId && !db.prepare("SELECT id FROM clearing_agents WHERE id = ?").get(d.clearingAgentId)) {
    res.status(422).json({ message: "Clearing agent not found." });
    return;
  }
  if (d.customsCaseId && !db.prepare("SELECT id FROM customs_cases WHERE id = ? AND shipmentId = ?").get(d.customsCaseId, d.shipmentId)) {
    res.status(422).json({ message: "Customs case does not belong to this shipment." });
    return;
  }
  if (d.paidAmount > d.amount + 0.01) {
    res.status(422).json({ message: "Paid amount cannot exceed total expense amount." });
    return;
  }
  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const paymentStatus = d.paidAmount >= d.amount - 0.01 ? "PAID" : d.paidAmount > 0 ? "PARTIALLY_PAID" : "ACCRUED";
  const id = newId();
  db.prepare(`
    INSERT INTO shipment_expenses (
      id, shipmentId, clearingAgentId, customsCaseId, category, vendorName, description,
      amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate,
      paymentMethod, referenceNumber, expenseDate, recordedById
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    d.shipmentId,
    d.clearingAgentId || null,
    d.customsCaseId || null,
    d.category,
    d.vendorName || null,
    d.description,
    d.amount,
    d.paidAmount,
    paymentStatus,
    fx.currency,
    fx.exchangeRate,
    fx.convertedAmountUgx,
    fx.conversionDate,
    d.paymentMethod || null,
    d.referenceNumber || null,
    d.expenseDate,
    req.user.id
  );
  const createdExpense = db.prepare("SELECT * FROM shipment_expenses WHERE id = ?").get(id);
  void mirrorRowToSupabase("shipment_expenses", createdExpense);
  logAudit({ userId: req.user.id, action: "CREATE_SHIPMENT_EXPENSE", entity: "ShipmentExpense", entityId: id, ipAddress: getClientIp(req), metadata: { category: d.category, amount: d.amount } });
  res.status(201).json(createdExpense);
});
router3.patch("/expenses/:id/pay", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (req, res) => {
  const parsed = z3.object({
    paidAmount: z3.coerce.number().positive(),
    paymentMethod: z3.enum(PAYMENT_METHODS),
    referenceNumber: z3.string().trim().max(120).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Valid payment amount and method required." });
    return;
  }
  const exp = db.prepare("SELECT amount, paidAmount, paymentStatus, currency FROM shipment_expenses WHERE id = ?").get(req.params.id);
  if (!exp) {
    res.status(404).json({ message: "Expense not found" });
    return;
  }
  const remaining = Math.max(0, Number(exp.amount) - Number(exp.paidAmount || 0));
  if (exp.paymentStatus === "PAID" || remaining <= 0.01) {
    res.status(400).json({ message: "This expense is already fully paid." });
    return;
  }
  if (parsed.data.paidAmount > remaining + 0.01) {
    res.status(422).json({
      message: `Settlement amount (${parsed.data.paidAmount.toLocaleString()} ${exp.currency}) exceeds remaining unpaid balance (${remaining.toLocaleString()} ${exp.currency}).`
    });
    return;
  }
  const newPaid = Math.min(exp.amount, Number(exp.paidAmount || 0) + parsed.data.paidAmount);
  const status = newPaid >= exp.amount - 0.01 ? "PAID" : "PARTIALLY_PAID";
  db.prepare(`
    UPDATE shipment_expenses SET paidAmount = ?, paymentStatus = ?, paymentMethod = ?, referenceNumber = COALESCE(?, referenceNumber), updatedAt = datetime('now')
    WHERE id = ?
  `).run(newPaid, status, parsed.data.paymentMethod, parsed.data.referenceNumber || null, req.params.id);
  const settledExpense = db.prepare("SELECT * FROM shipment_expenses WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("shipment_expenses", settledExpense);
  logAudit({ userId: req.user.id, action: "SETTLE_SHIPMENT_EXPENSE", entity: "ShipmentExpense", entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(settledExpense);
});
router3.get("/profitability", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE"), (_req, res) => {
  const rows = db.prepare(
    `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.shipmentMode, s.status,
              c.companyName as customerName,
              COALESCE(s.convertedRevenueUgx, 0) as agreedRevenueUgx,
              COALESCE((SELECT SUM(ci.convertedTotalUgx - (ci.creditNotesTotal * ci.exchangeRate)) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED'), 0) as customerBilledUgx,
              COALESCE((SELECT SUM(ci.paidAmount * ci.exchangeRate) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED'), 0) as customerReceivedUgx,
              COALESCE((SELECT SUM(ti.convertedAmountUgx) FROM transporter_invoices ti WHERE ti.shipmentId = s.id AND ti.status != 'CANCELLED'), 0) as transporterBilledUgx,
              COALESCE((SELECT SUM(ti.paidAmount * ti.exchangeRate) FROM transporter_invoices ti WHERE ti.shipmentId = s.id AND ti.status != 'CANCELLED'), 0) as transporterPaidUgx,
              COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id AND e.category IN ('CLEARING_AGENT','CUSTOMS_DUTIES')), 0) as clearingCostUgx,
              COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id AND e.category IN ('HANDLING_STORAGE','PORT_AIRPORT_CHARGES')), 0) as handlingCostUgx,
              COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id AND e.category NOT IN ('CLEARING_AGENT','CUSTOMS_DUTIES','HANDLING_STORAGE','PORT_AIRPORT_CHARGES')), 0) as otherCostUgx,
              COALESCE((SELECT SUM(e.paidAmount * e.exchangeRate) FROM shipment_expenses e WHERE e.shipmentId = s.id), 0) as expensesPaidUgx
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       ORDER BY s.createdAt DESC`
  ).all();
  const enriched = rows.map((r) => {
    const billed = Number(r.customerBilledUgx || 0);
    const revenueBasis = billed > 0 ? billed : Number(r.agreedRevenueUgx || 0);
    const received = Number(r.customerReceivedUgx || 0);
    const transporterAccrued = Number(r.transporterBilledUgx || 0);
    const transporterPaid = Number(r.transporterPaidUgx || 0);
    const clearing = Number(r.clearingCostUgx || 0);
    const handling = Number(r.handlingCostUgx || 0);
    const other = Number(r.otherCostUgx || 0);
    const totalAccruedCosts = transporterAccrued + clearing + handling + other;
    const totalCashPaidOut = transporterPaid + Number(r.expensesPaidUgx || 0);
    const grossContributionAccrued = revenueBasis - totalAccruedCosts;
    const cashContribution = received - totalCashPaidOut;
    return {
      ...r,
      revenueBasisUgx: revenueBasis,
      totalAccruedCostsUgx: totalAccruedCosts,
      totalCashPaidOutUgx: totalCashPaidOut,
      grossContributionUgx: grossContributionAccrued,
      grossMarginPct: revenueBasis > 0 ? Number((grossContributionAccrued / revenueBasis * 100).toFixed(1)) : 0,
      cashContributionUgx: cashContribution
    };
  });
  res.json({ data: enriched });
});
router3.get("/analytics/dashboard", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"), (_req, res) => {
  const totalShipments = db.prepare("SELECT COUNT(*) as c FROM shipments").get().c;
  const activeShipments = db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status NOT IN ('DELIVERED','CANCELLED')`).get().c;
  const awaitingCollection = db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('BOOKING_RECEIVED','AWAITING_COLLECTION')`).get().c;
  const pendingBookings = awaitingCollection;
  const inTransit = db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('CARGO_COLLECTED','DISPATCHED','IN_TRANSIT','OUT_FOR_DELIVERY')`).get().c;
  const customsPending = db.prepare(`SELECT COUNT(*) as c FROM customs_cases WHERE status != 'CLEARED'`).get().c;
  const delayedShipments = db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('DELAYED','EXCEPTION_REPORTED')`).get().c;
  const completedShipments = db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status = 'DELIVERED'`).get().c;
  const pendingQuotations = db.prepare(`SELECT COUNT(*) as c FROM customer_quotations WHERE status IN ('REQUESTED','DRAFT','SENT')`).get().c;
  const openRfqs = db.prepare(`SELECT COUNT(*) as c FROM rfqs WHERE status IN ('OPEN','QUOTED')`).get().c;
  const verifiedTransporters = db.prepare(`SELECT COUNT(*) as c FROM transporters WHERE isActive = 1 AND verificationStatus = 'VERIFIED'`).get().c;
  const pendingVerificationTransporters = db.prepare(`SELECT COUNT(*) as c FROM transporters WHERE isActive = 1 AND verificationStatus = 'PENDING_VERIFICATION'`).get().c;
  const ar = db.prepare(
    `SELECT
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN convertedTotalUgx - (creditNotesTotal * exchangeRate) ELSE 0 END), 0) as totalBilledUgx,
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN paidAmount * exchangeRate ELSE 0 END), 0) as totalCollectedUgx,
         COALESCE(SUM(CASE WHEN status IN ('ISSUED','PARTIALLY_PAID','DISPUTED') THEN balanceDue * exchangeRate ELSE 0 END), 0) as customerReceivablesUgx,
         SUM(CASE WHEN status IN ('ISSUED','PARTIALLY_PAID','DISPUTED') AND balanceDue > 0 THEN 1 ELSE 0 END) as outstandingInvoicesCount
       FROM customer_invoices`
  ).get();
  const ap = db.prepare(
    `SELECT
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN convertedAmountUgx ELSE 0 END), 0) as transporterAccruedUgx,
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN paidAmount * exchangeRate ELSE 0 END), 0) as transporterPaidUgx,
         COALESCE(SUM(CASE WHEN status IN ('PENDING_APPROVAL','APPROVED','PARTIALLY_PAID') THEN balanceDue * exchangeRate ELSE 0 END), 0) as transporterPayablesDueUgx
       FROM transporter_invoices`
  ).get();
  const expTotals = db.prepare(
    `SELECT
         COALESCE(SUM(convertedAmountUgx), 0) as otherAccruedUgx,
         COALESCE(SUM(paidAmount * exchangeRate), 0) as otherPaidUgx,
         COALESCE(SUM((amount - paidAmount) * exchangeRate), 0) as otherPayablesDueUgx
       FROM shipment_expenses`
  ).get();
  const totalAccruedCostsUgx = ap.transporterAccruedUgx + expTotals.otherAccruedUgx;
  const grossContributionUgx = ar.totalBilledUgx - totalAccruedCostsUgx;
  const grossMarginPct = ar.totalBilledUgx > 0 ? Number((grossContributionUgx / ar.totalBilledUgx * 100).toFixed(1)) : 0;
  const deliveryTiming = db.prepare(
    `SELECT AVG(julianday(actualDelivery) - julianday(bookingDate)) as avgDays,
              COUNT(*) as deliveredCount,
              SUM(CASE WHEN deliveryDeadline IS NOT NULL AND actualDelivery <= deliveryDeadline THEN 1 ELSE 0 END) as onTimeCount,
              SUM(CASE WHEN deliveryDeadline IS NOT NULL THEN 1 ELSE 0 END) as deadlineEvaluated
       FROM shipments WHERE status = 'DELIVERED' AND actualDelivery IS NOT NULL`
  ).get();
  const customsTiming = db.prepare(
    `SELECT AVG((julianday(clearedAt) - julianday(submittedAt)) * 24) as avgHours, COUNT(*) as clearedCount
       FROM customs_cases WHERE status = 'CLEARED' AND submittedAt IS NOT NULL AND clearedAt IS NOT NULL`
  ).get();
  const routeProfitability = db.prepare(
    `SELECT s.originCity || ' \u2192 ' || s.destCity as corridor,
              COUNT(*) as shipments,
              COALESCE(SUM(s.convertedRevenueUgx), 0) as revenueUgx,
              COALESCE(SUM(
                COALESCE((SELECT SUM(ti.convertedAmountUgx) FROM transporter_invoices ti WHERE ti.shipmentId = s.id AND ti.status != 'CANCELLED'), 0) +
                COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id), 0)
              ), 0) as directCostsUgx
       FROM shipments s
       GROUP BY s.originCity, s.destCity
       ORDER BY revenueUgx DESC
       LIMIT 8`
  ).all();
  const routeStats = routeProfitability.map((r) => ({
    ...r,
    grossProfitUgx: r.revenueUgx - r.directCostsUgx,
    marginPct: r.revenueUgx > 0 ? Number(((r.revenueUgx - r.directCostsUgx) / r.revenueUgx * 100).toFixed(1)) : 0
  }));
  const monthlyRevenue = db.prepare(
    `SELECT substr(invoiceDate, 1, 7) as month,
              COALESCE(SUM(convertedTotalUgx - (creditNotesTotal * exchangeRate)), 0) as billedUgx,
              COALESCE(SUM(paidAmount * exchangeRate), 0) as collectedUgx
       FROM customer_invoices
       WHERE status != 'CANCELLED'
       GROUP BY substr(invoiceDate, 1, 7)
       ORDER BY month ASC
       LIMIT 12`
  ).all();
  const transporterScorecard = db.prepare(
    `SELECT t.id, t.businessName, t.verificationStatus, t.rating, t.completedJobsCount, t.onTimeJobsCount,
              (SELECT COUNT(*) FROM transporter_assignments ta WHERE ta.transporterId = t.id) as activeAssignments,
              (SELECT COALESCE(SUM(ti.balanceDue * ti.exchangeRate), 0) FROM transporter_invoices ti WHERE ti.transporterId = t.id AND ti.status IN ('PENDING_APPROVAL','APPROVED','PARTIALLY_PAID')) as payableDueUgx
       FROM transporters t
       WHERE t.isActive = 1
       ORDER BY t.rating DESC, t.completedJobsCount DESC
       LIMIT 10`
  ).all();
  const customerPerformance = db.prepare(
    `SELECT c.id, c.companyName,
              (SELECT COUNT(*) FROM shipments s WHERE s.customerId = c.id) as shipmentCount,
              COALESCE((SELECT SUM(ci.convertedTotalUgx) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status != 'CANCELLED'), 0) as totalBilledUgx,
              COALESCE((SELECT SUM(ci.paidAmount * ci.exchangeRate) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status != 'CANCELLED'), 0) as totalPaidUgx,
              COALESCE((SELECT SUM(ci.balanceDue * ci.exchangeRate) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status IN ('ISSUED','PARTIALLY_PAID','DISPUTED')), 0) as balanceDueUgx
       FROM customers c
       WHERE c.isActive = 1
       ORDER BY totalBilledUgx DESC
       LIMIT 10`
  ).all();
  const recentShipments = db.prepare(
    `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.shipmentMode, s.originCity, s.originCountry,
              s.destCity, s.destCountry, s.status, s.agreedCustomerRevenue, s.currency, s.convertedRevenueUgx,
              s.bookingDate, s.deliveryDeadline, c.companyName as customerName,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.shipmentId = s.id) as legCount
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       ORDER BY s.createdAt DESC
       LIMIT 8`
  ).all();
  const recentActivity = db.prepare(
    `SELECT te.id, te.shipmentId, te.previousStatus, te.status, te.location, te.notes, te.recordedAt,
              s.trackingNumber, s.shipmentNumber, u.name as recordedByName
       FROM tracking_events te
       JOIN shipments s ON s.id = te.shipmentId
       LEFT JOIN users u ON u.id = te.recordedById
       ORDER BY te.recordedAt DESC
       LIMIT 10`
  ).all();
  const upcomingDeliveries = db.prepare(
    `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.status, s.deliveryDeadline,
              c.companyName as customerName, t.businessName as transporterName, d.name as driverName
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN transporters t ON t.id = s.transporterId
       LEFT JOIN drivers d ON d.id = s.driverId
       WHERE s.deliveryDeadline IS NOT NULL AND s.status NOT IN ('DELIVERED','CANCELLED')
       ORDER BY s.deliveryDeadline ASC
       LIMIT 8`
  ).all();
  const delayedAlerts = db.prepare(
    `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.status, s.deliveryDeadline,
              c.companyName as customerName,
              (SELECT te.notes FROM tracking_events te WHERE te.shipmentId = s.id ORDER BY te.recordedAt DESC LIMIT 1) as latestNote
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       WHERE (s.status IN ('DELAYED','EXCEPTION_REPORTED') OR (s.deliveryDeadline IS NOT NULL AND date(s.deliveryDeadline) < date('now') AND s.status NOT IN ('DELIVERED','CANCELLED')))
       ORDER BY s.updatedAt DESC
       LIMIT 8`
  ).all();
  const activeMapPoints = db.prepare(
    `SELECT s.id, s.trackingNumber, s.originCity, s.destCity, s.status, s.vehicleReg,
              COALESCE((SELECT gl.latitude FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
                       (SELECT te.latitude FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lat,
              COALESCE((SELECT gl.longitude FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
                       (SELECT te.longitude FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lng,
              CASE WHEN EXISTS (SELECT 1 FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))) THEN 'GPS'
                   WHEN EXISTS (SELECT 1 FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL) THEN 'MILESTONE'
                   ELSE 'ROUTE' END as locationSource,
              COALESCE((SELECT gl.recordedAt FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
                       (SELECT te.recordedAt FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as locationUpdatedAt,
              COALESCE((SELECT te.location FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 ORDER BY te.recordedAt DESC LIMIT 1), s.destCity) as lastLocation
       FROM shipments s
       WHERE s.status NOT IN ('DELIVERED','CANCELLED')`
  ).all();
  const customersCount = db.prepare(`SELECT COUNT(*) as c FROM customers WHERE isActive = 1`).get().c;
  const transportersCount = db.prepare(`SELECT COUNT(*) as c FROM transporters WHERE isActive = 1`).get().c;
  const clearingAgentsCount = db.prepare(`SELECT COUNT(*) as c FROM clearing_agents WHERE isActive = 1`).get().c;
  const invoicesCount = db.prepare(`SELECT COUNT(*) as c FROM customer_invoices WHERE status != 'CANCELLED'`).get().c;
  const routesCount = db.prepare(`SELECT COUNT(*) as c FROM routes WHERE isActive = 1`).get().c;
  const companyRow = db.prepare(`SELECT companyName, logoUrl, address, phone, email, registrationNo, tin, paymentInstructions FROM company_settings WHERE id = 'default'`).get();
  const hasContact = Boolean(companyRow?.phone?.trim() && companyRow?.email?.trim() && companyRow?.address?.trim());
  const hasLegalIds = Boolean(companyRow?.tin?.trim() || companyRow?.registrationNo?.trim());
  const hasPaymentInstructions = Boolean(companyRow?.paymentInstructions?.trim());
  const hasLogo = Boolean(companyRow?.logoUrl?.trim());
  const companyReady = hasContact && (hasLegalIds || hasPaymentInstructions);
  res.json({
    summary: {
      totalShipments,
      activeShipments,
      awaitingCollection,
      pendingBookings,
      inTransit,
      customsPending,
      delayedShipments,
      completedShipments,
      deliveredShipments: completedShipments,
      registeredCustomers: customersCount,
      pendingQuotations,
      outstandingInvoicesCount: ar.outstandingInvoicesCount || 0,
      outstandingInvoicesAmountUgx: ar.customerReceivablesUgx,
      openRfqs,
      verifiedTransporters,
      pendingVerificationTransporters,
      totalBilledUgx: ar.totalBilledUgx,
      totalCollectedUgx: ar.totalCollectedUgx,
      customerReceivablesUgx: ar.customerReceivablesUgx,
      transporterPayablesDueUgx: ap.transporterPayablesDueUgx,
      otherPayablesDueUgx: expTotals.otherPayablesDueUgx,
      totalLiabilitiesDueUgx: ap.transporterPayablesDueUgx + expTotals.otherPayablesDueUgx,
      totalAccruedCostsUgx,
      grossContributionUgx,
      grossMarginPct,
      avgDeliveryDays: deliveryTiming.avgDays != null ? Number(deliveryTiming.avgDays.toFixed(1)) : null,
      onTimeRatePct: deliveryTiming.deadlineEvaluated > 0 ? Math.round((deliveryTiming.onTimeCount || 0) / deliveryTiming.deadlineEvaluated * 100) : null,
      avgCustomsClearanceHours: customsTiming.avgHours != null ? Number(customsTiming.avgHours.toFixed(1)) : null
    },
    startupProgress: {
      customersCount,
      transportersCount,
      verifiedTransportersCount: verifiedTransporters,
      clearingAgentsCount,
      invoicesCount,
      routesCount,
      companyProfile: {
        hasLogo,
        hasContact,
        hasLegalIds,
        hasPaymentInstructions,
        companyReady
      }
    },
    routeStats,
    monthlyRevenue,
    transporterScorecard,
    customerPerformance,
    recentShipments,
    recentActivity,
    upcomingDeliveries,
    delayedAlerts,
    activeMapPoints
  });
});
router3.get("/reports/summary", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "FINANCE", "OPERATIONS"), (req, res) => {
  const { from, to } = req.query;
  const invCond = ["1 = 1"];
  const invP = [];
  if (from) {
    invCond.push("i.invoiceDate >= ?");
    invP.push(from);
  }
  if (to) {
    invCond.push("i.invoiceDate <= ?");
    invP.push(`${to}T23:59:59`);
  }
  const customerInvoices = db.prepare(
    `SELECT i.*, s.trackingNumber, s.originCity, s.destCity, c.companyName as customerName
       FROM customer_invoices i
       JOIN shipments s ON s.id = i.shipmentId
       JOIN customers c ON c.id = i.customerId
       WHERE ${invCond.join(" AND ")}
       ORDER BY i.invoiceDate DESC`
  ).all(...invP);
  const tinvCond = ["1 = 1"];
  const tinvP = [];
  if (from) {
    tinvCond.push("ti.invoiceDate >= ?");
    tinvP.push(from);
  }
  if (to) {
    tinvCond.push("ti.invoiceDate <= ?");
    tinvP.push(`${to}T23:59:59`);
  }
  const transporterInvoices = db.prepare(
    `SELECT ti.*, t.businessName as transporterName, s.trackingNumber
       FROM transporter_invoices ti
       JOIN transporters t ON t.id = ti.transporterId
       JOIN shipments s ON s.id = ti.shipmentId
       WHERE ${tinvCond.join(" AND ")}
       ORDER BY ti.invoiceDate DESC`
  ).all(...tinvP);
  const expCond = ["1 = 1"];
  const expP = [];
  if (from) {
    expCond.push("e.expenseDate >= ?");
    expP.push(from);
  }
  if (to) {
    expCond.push("e.expenseDate <= ?");
    expP.push(`${to}T23:59:59`);
  }
  const expenses = db.prepare(
    `SELECT e.*, s.trackingNumber, ca.companyName as clearingAgentName
       FROM shipment_expenses e
       JOIN shipments s ON s.id = e.shipmentId
       LEFT JOIN clearing_agents ca ON ca.id = e.clearingAgentId
       WHERE ${expCond.join(" AND ")}
       ORDER BY e.expenseDate DESC`
  ).all(...expP);
  const shpCond = ["1 = 1"];
  const shpP = [];
  if (from) {
    shpCond.push("s.bookingDate >= ?");
    shpP.push(from);
  }
  if (to) {
    shpCond.push("s.bookingDate <= ?");
    shpP.push(`${to}T23:59:59`);
  }
  const shipmentsByStatus = db.prepare(
    `SELECT s.status, COUNT(*) as count
       FROM shipments s
       WHERE ${shpCond.join(" AND ")}
       GROUP BY s.status
       ORDER BY count DESC`
  ).all(...shpP);
  const delayedShipments = db.prepare(
    `SELECT s.id, s.shipmentNumber, s.trackingNumber, s.originCity, s.destCity, s.status, s.deliveryDeadline, c.companyName as customerName
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       WHERE (s.status IN ('DELAYED','EXCEPTION_REPORTED') OR (s.deliveryDeadline IS NOT NULL AND date(s.deliveryDeadline) < date('now') AND s.status NOT IN ('DELIVERED','CANCELLED')))
       ORDER BY s.updatedAt DESC`
  ).all();
  const shipmentsByCustomer = db.prepare(
    `SELECT c.id, c.customerCode, c.companyName, COUNT(s.id) as shipmentCount,
              SUM(CASE WHEN s.status = 'DELIVERED' THEN 1 ELSE 0 END) as deliveredCount,
              COALESCE(SUM(s.convertedRevenueUgx), 0) as agreedRevenueUgx
       FROM customers c
       LEFT JOIN shipments s ON s.customerId = c.id
       WHERE c.isActive = 1
       GROUP BY c.id
       ORDER BY shipmentCount DESC, c.companyName ASC`
  ).all();
  res.json({ customerInvoices, transporterInvoices, expenses, shipmentsByStatus, delayedShipments, shipmentsByCustomer });
});
router3.get("/audit-logs", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), (_req, res) => {
  const rows = db.prepare(
    `SELECT a.*, u.name as userName, u.email as userEmail, u.role as userRole
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.userId
       ORDER BY a.createdAt DESC
       LIMIT 200`
  ).all();
  res.json({ data: rows });
});
var finance_default = router3;

// server/routes/network.ts
import { Router as Router4 } from "express";
import fs5 from "fs";
import multer from "multer";
import path2 from "path";
import { z as z4 } from "zod";
var router4 = Router4();
var trnDocStorage = multer.diskStorage({
  destination: TRANSPORTER_DOCS_DIR,
  filename: (_req, file, cb) => {
    const ext = path2.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "") || ".bin";
    cb(null, `trndoc-${newId()}${ext}`);
  }
});
var uploadTrnDoc = multer({ storage: trnDocStorage, limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
var customerSchema = z4.object({
  companyName: z4.string().trim().min(2).max(160),
  contactPerson: z4.string().trim().max(120).optional().nullable(),
  phone: z4.string().trim().max(30).optional().nullable(),
  email: z4.string().trim().email().optional().nullable().or(z4.literal("")),
  tin: z4.string().trim().max(60).optional().nullable(),
  registrationNo: z4.string().trim().max(80).optional().nullable(),
  address: z4.string().trim().max(240).optional().nullable(),
  city: z4.string().trim().max(100).optional().nullable(),
  country: z4.string().trim().max(80).default("Uganda"),
  billingCurrency: z4.enum(CURRENCIES).default("UGX"),
  paymentTermsDays: z4.coerce.number().int().min(0).max(180).default(14),
  notes: z4.string().trim().max(500).optional().nullable()
});
router4.get("/customers", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CUSTOMER"), (req, res) => {
  const { search } = req.query;
  const conditions = ["c.isActive = 1"];
  const params = [];
  if (req.user.role === "CUSTOMER") {
    if (!req.user.customerId) {
      res.json({ data: [] });
      return;
    }
    conditions.push("c.id = ?");
    params.push(req.user.customerId);
  }
  if (search) {
    conditions.push("(c.companyName LIKE ? OR c.customerCode LIKE ? OR c.contactPerson LIKE ? OR c.city LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const rows = db.prepare(
    `SELECT c.*,
              (SELECT COUNT(*) FROM shipments s WHERE s.customerId = c.id) as shipmentCount,
              (SELECT COUNT(*) FROM customer_quotations q WHERE q.customerId = c.id) as quotationCount,
              (SELECT COUNT(*) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status != 'CANCELLED') as invoiceCount,
              (SELECT COALESCE(SUM(ci.balanceDue * ci.exchangeRate), 0) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status IN ('ISSUED','PARTIALLY_PAID','DISPUTED')) as outstandingUgx
       FROM customers c
       WHERE ${conditions.join(" AND ")}
       ORDER BY c.companyName ASC`
  ).all(...params);
  res.json({ data: rows });
});
router4.get("/customers/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CUSTOMER"), (req, res) => {
  if (req.user.role === "CUSTOMER" && req.user.customerId !== req.params.id) {
    res.status(403).json({ message: "You may only view your own customer profile." });
    return;
  }
  const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(req.params.id);
  if (!customer) {
    res.status(404).json({ message: "Customer not found" });
    return;
  }
  const shipments = db.prepare(
    `SELECT id, shipmentNumber, trackingNumber, shipmentMode, originCity, originCountry, destCity, destCountry,
              cargoDescription, status, bookingDate, deliveryDeadline, actualDelivery, agreedCustomerRevenue, currency
       FROM shipments WHERE customerId = ? ORDER BY createdAt DESC LIMIT 100`
  ).all(req.params.id);
  const quotations = db.prepare(
    `SELECT id, quoteNumber, shipmentMode, originCity, destCity, cargoDescription, totalAmount, currency, status, validUntil, createdAt
       FROM customer_quotations WHERE customerId = ? ORDER BY createdAt DESC LIMIT 100`
  ).all(req.params.id);
  const invoices = db.prepare(
    `SELECT ci.id, ci.invoiceNumber, ci.shipmentId, s.trackingNumber, ci.totalAmount, ci.paidAmount, ci.balanceDue, ci.currency, ci.status, ci.invoiceDate, ci.dueDate
       FROM customer_invoices ci
       LEFT JOIN shipments s ON s.id = ci.shipmentId
       WHERE ci.customerId = ? ORDER BY ci.invoiceDate DESC LIMIT 100`
  ).all(req.params.id);
  res.json({ customer, shipments, quotations, invoices });
});
router4.post("/customers", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid customer data", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const cleanEmail = d.email?.trim() || null;
  const cleanPhone = d.phone?.trim() || null;
  if (cleanEmail) {
    const dupEmail = db.prepare("SELECT id, companyName FROM customers WHERE isActive = 1 AND LOWER(email) = LOWER(?)").get(cleanEmail);
    if (dupEmail) {
      res.status(409).json({ message: `A customer with email "${cleanEmail}" already exists (${dupEmail.companyName}).` });
      return;
    }
  }
  if (cleanPhone) {
    const dupCompanyPhone = db.prepare("SELECT id, companyName FROM customers WHERE isActive = 1 AND LOWER(companyName) = LOWER(?) AND phone = ?").get(d.companyName, cleanPhone);
    if (dupCompanyPhone) {
      res.status(409).json({ message: `Customer "${dupCompanyPhone.companyName}" with phone ${cleanPhone} is already registered.` });
      return;
    }
  }
  const id = newId();
  const customerCode = generateNextCustomerCode();
  db.prepare(`
    INSERT INTO customers (id, customerCode, companyName, contactPerson, phone, email, tin, registrationNo, address, city, country, billingCurrency, paymentTermsDays, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    customerCode,
    d.companyName,
    d.contactPerson || null,
    cleanPhone,
    cleanEmail,
    d.tin || null,
    d.registrationNo || null,
    d.address || null,
    d.city || null,
    d.country,
    d.billingCurrency,
    d.paymentTermsDays,
    d.notes || null
  );
  const created = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
  void mirrorRowToSupabase("customers", created);
  logAudit({ userId: req.user.id, action: "CREATE_CUSTOMER", entity: "Customer", entityId: id, ipAddress: getClientIp(req), metadata: { companyName: d.companyName, customerCode } });
  res.status(201).json(created);
});
router4.put("/customers/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const existing = db.prepare("SELECT id, companyName, phone, email FROM customers WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Customer not found" });
    return;
  }
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid customer update", errors: parsed.error.flatten() });
    return;
  }
  const nextEmail = parsed.data.email !== void 0 ? parsed.data.email?.trim() || null : existing.email;
  const nextCompany = parsed.data.companyName ?? existing.companyName;
  const nextPhone = parsed.data.phone !== void 0 ? parsed.data.phone?.trim() || null : existing.phone;
  if (nextEmail) {
    const dupEmail = db.prepare("SELECT id, companyName FROM customers WHERE isActive = 1 AND id != ? AND LOWER(email) = LOWER(?)").get(req.params.id, nextEmail);
    if (dupEmail) {
      res.status(409).json({ message: `Another customer (${dupEmail.companyName}) already uses email "${nextEmail}".` });
      return;
    }
  }
  if (nextPhone) {
    const dupCompanyPhone = db.prepare("SELECT id FROM customers WHERE isActive = 1 AND id != ? AND LOWER(companyName) = LOWER(?) AND phone = ?").get(req.params.id, nextCompany, nextPhone);
    if (dupCompanyPhone) {
      res.status(409).json({ message: "Another customer record with the same name and phone already exists." });
      return;
    }
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== void 0);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    db.prepare(`UPDATE customers SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([, v]) => v === "" ? null : v),
      req.params.id
    );
  }
  const updated = db.prepare("SELECT * FROM customers WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("customers", updated);
  logAudit({ userId: req.user.id, action: "UPDATE_CUSTOMER", entity: "Customer", entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updated);
});
var transporterSchema = z4.object({
  businessName: z4.string().trim().min(2).max(180),
  contactPerson: z4.string().trim().max(120).optional().nullable(),
  phone: z4.string().trim().max(30).optional().nullable(),
  email: z4.string().trim().email().optional().nullable().or(z4.literal("")),
  country: z4.string().trim().max(80).default("Uganda"),
  operatingRegions: z4.string().trim().max(300).optional().nullable(),
  availableRoutes: z4.string().trim().max(400).optional().nullable(),
  transportServices: z4.string().trim().max(300).optional().nullable(),
  vehicleTypes: z4.string().trim().max(240).optional().nullable(),
  pricingNotes: z4.string().trim().max(400).optional().nullable(),
  bankName: z4.string().trim().max(120).optional().nullable(),
  bankAccountName: z4.string().trim().max(120).optional().nullable(),
  bankAccountNo: z4.string().trim().max(60).optional().nullable(),
  mobileMoneyNumber: z4.string().trim().max(40).optional().nullable(),
  mobileMoneyProvider: z4.enum(["MTN_MOMO", "AIRTEL_MONEY", "OTHER", ""]).optional().nullable(),
  tin: z4.string().trim().max(60).optional().nullable(),
  registrationNo: z4.string().trim().max(80).optional().nullable()
});
router4.get("/transporters", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "TRANSPORTER_ADMIN"), (req, res) => {
  const { search, verificationStatus, includeInactive } = req.query;
  const conditions = includeInactive === "1" ? ["1 = 1"] : ["t.isActive = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    if (!req.user.transporterId) {
      res.json({ data: [] });
      return;
    }
    conditions.push("t.id = ?");
    params.push(req.user.transporterId);
  }
  if (verificationStatus) {
    conditions.push("t.verificationStatus = ?");
    params.push(verificationStatus);
  }
  if (search) {
    conditions.push("(t.businessName LIKE ? OR t.operatingRegions LIKE ? OR t.availableRoutes LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const rows = db.prepare(
    `SELECT t.*,
              (SELECT COUNT(*) FROM vehicles v WHERE v.transporterId = t.id AND v.isActive = 1) as vehicleCount,
              (SELECT COUNT(*) FROM drivers d WHERE d.transporterId = t.id AND d.isActive = 1) as driverCount,
              (SELECT COUNT(*) FROM transporter_documents td WHERE td.transporterId = t.id) as documentCount,
              (SELECT COUNT(*) FROM transporter_assignments ta WHERE ta.transporterId = t.id) as totalAssignments,
              (SELECT COALESCE(SUM(ti.balanceDue * ti.exchangeRate), 0) FROM transporter_invoices ti WHERE ti.transporterId = t.id AND ti.status IN ('PENDING_APPROVAL','APPROVED','PARTIALLY_PAID')) as payableBalanceUgx
       FROM transporters t
       WHERE ${conditions.join(" AND ")}
       ORDER BY CASE t.verificationStatus WHEN 'VERIFIED' THEN 0 WHEN 'PENDING_VERIFICATION' THEN 1 ELSE 2 END, t.businessName ASC`
  ).all(...params);
  res.json({ data: rows });
});
router4.post("/transporters", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = transporterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid transporter details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  db.prepare(`
    INSERT INTO transporters (
      id, businessName, contactPerson, phone, email, country, operatingRegions, availableRoutes,
      transportServices, vehicleTypes, pricingNotes, bankName, bankAccountName, bankAccountNo,
      mobileMoneyNumber, mobileMoneyProvider, tin, registrationNo, verificationStatus
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION')
  `).run(
    id,
    d.businessName,
    d.contactPerson || null,
    d.phone || null,
    d.email || null,
    d.country,
    d.operatingRegions || null,
    d.availableRoutes || null,
    d.transportServices || null,
    d.vehicleTypes || null,
    d.pricingNotes || null,
    d.bankName || null,
    d.bankAccountName || null,
    d.bankAccountNo || null,
    d.mobileMoneyNumber || null,
    d.mobileMoneyProvider || null,
    d.tin || null,
    d.registrationNo || null
  );
  const createdTrn = db.prepare("SELECT * FROM transporters WHERE id = ?").get(id);
  void mirrorRowToSupabase("transporters", createdTrn);
  logAudit({ userId: req.user.id, action: "CREATE_TRANSPORTER", entity: "Transporter", entityId: id, ipAddress: getClientIp(req), metadata: { businessName: d.businessName } });
  res.status(201).json(createdTrn);
});
router4.put("/transporters/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== req.params.id) {
    res.status(403).json({ message: "You may only update your own transporter profile." });
    return;
  }
  if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(req.params.id)) {
    res.status(404).json({ message: "Transporter not found" });
    return;
  }
  const parsed = transporterSchema.extend({ isActive: z4.boolean().optional() }).partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid transporter update", errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(
    ([k, v]) => v !== void 0 && !(k === "isActive" && req.user.role === "TRANSPORTER_ADMIN")
  );
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    db.prepare(`UPDATE transporters SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => k === "isActive" ? v ? 1 : 0 : v === "" ? null : v),
      req.params.id
    );
  }
  const updatedTrn = db.prepare("SELECT * FROM transporters WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("transporters", updatedTrn);
  logAudit({ userId: req.user.id, action: "UPDATE_TRANSPORTER", entity: "Transporter", entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updatedTrn);
});
router4.patch("/transporters/:id/verify", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), (req, res) => {
  if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(req.params.id)) {
    res.status(404).json({ message: "Transporter not found" });
    return;
  }
  const parsed = z4.object({
    verificationStatus: z4.enum(VERIFICATION_STATUSES),
    verificationNotes: z4.string().trim().max(500).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid verification decision" });
    return;
  }
  const verifiedAt = parsed.data.verificationStatus === "VERIFIED" ? (/* @__PURE__ */ new Date()).toISOString() : null;
  db.prepare(`
    UPDATE transporters
    SET verificationStatus = ?, verificationNotes = ?, verifiedById = ?, verifiedAt = COALESCE(?, verifiedAt), updatedAt = datetime('now')
    WHERE id = ?
  `).run(parsed.data.verificationStatus, parsed.data.verificationNotes || null, req.user.id, verifiedAt, req.params.id);
  const verifiedTrn = db.prepare("SELECT * FROM transporters WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("transporters", verifiedTrn);
  logAudit({ userId: req.user.id, action: "VERIFY_TRANSPORTER", entity: "Transporter", entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  dispatchNotification({
    eventType: "TRANSPORTER_ASSIGNMENT",
    title: "Transporter Verification Updated",
    message: `Verification status changed to ${parsed.data.verificationStatus.replace(/_/g, " ")}.`,
    entityType: "Transporter",
    entityId: req.params.id,
    transporterId: req.params.id
  });
  res.json(verifiedTrn);
});
router4.get("/transporters/:id/documents", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== req.params.id) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(req.params.id)) {
    res.status(404).json({ message: "Transporter not found" });
    return;
  }
  const rows = db.prepare("SELECT * FROM transporter_documents WHERE transporterId = ? ORDER BY createdAt DESC").all(req.params.id);
  res.json({ data: rows });
});
router4.post(
  "/transporters/:id/documents",
  authenticate,
  authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"),
  uploadLimiter,
  uploadTrnDoc.single("file"),
  async (req, res) => {
    if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== req.params.id) {
      if (req.file) fs5.unlink(req.file.path, () => {
      });
      res.status(403).json({ message: "Access denied" });
      return;
    }
    if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(req.params.id)) {
      if (req.file) fs5.unlink(req.file.path, () => {
      });
      res.status(404).json({ message: "Transporter not found" });
      return;
    }
    if (!req.file) {
      res.status(400).json({ message: "Please attach a PDF, JPEG, PNG, or WebP document." });
      return;
    }
    const magic = verifyFileMagicBytes(req.file.path);
    if (!magic.valid) {
      fs5.unlink(req.file.path, () => {
      });
      res.status(415).json({ message: "File signature rejected. Upload a genuine PDF or image." });
      return;
    }
    const parsed = z4.object({
      docType: z4.enum(TRANSPORTER_DOC_TYPES),
      title: z4.string().trim().min(2).max(160),
      documentNumber: z4.string().trim().max(80).optional().nullable(),
      expiryDate: z4.string().optional().nullable(),
      notes: z4.string().trim().max(300).optional().nullable()
    }).safeParse(req.body);
    if (!parsed.success) {
      fs5.unlink(req.file.path, () => {
      });
      res.status(422).json({ message: "Invalid compliance document metadata" });
      return;
    }
    const id = newId();
    const detectedMime = magic.detectedMime || req.file.mimetype;
    const storagePath = `transporters/${req.params.id}/${req.file.filename}`;
    const uploadRes = await uploadToSupabaseBucket({
      bucket: SUPABASE_BUCKETS.transporterDocuments,
      storagePath,
      localFilePath: req.file.path,
      contentType: detectedMime
    });
    db.prepare(`
      INSERT INTO transporter_documents (id, transporterId, docType, title, documentNumber, fileName, originalName, mimeType, sizeBytes, storageBucket, storagePath, expiryDate, notes, uploadedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.params.id,
      parsed.data.docType,
      parsed.data.title,
      parsed.data.documentNumber || null,
      req.file.filename,
      req.file.originalname,
      detectedMime,
      req.file.size,
      SUPABASE_BUCKETS.transporterDocuments,
      uploadRes.uploaded ? storagePath : null,
      parsed.data.expiryDate || null,
      parsed.data.notes || null,
      req.user.id
    );
    const savedDoc = db.prepare("SELECT * FROM transporter_documents WHERE id = ?").get(id);
    void mirrorRowToSupabase("transporter_documents", savedDoc);
    logAudit({ userId: req.user.id, action: "UPLOAD_TRANSPORTER_DOC", entity: "TransporterDocument", entityId: id, ipAddress: getClientIp(req) });
    res.status(201).json(savedDoc);
  }
);
router4.get("/transporters/:id/documents/:docId/file", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), async (req, res) => {
  if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== req.params.id) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  const doc = db.prepare("SELECT * FROM transporter_documents WHERE id = ? AND transporterId = ?").get(req.params.docId, req.params.id);
  if (!doc) {
    res.status(404).json({ message: "Document not found" });
    return;
  }
  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
  const safeName = path2.basename(doc.fileName);
  const fullPath = path2.resolve(TRANSPORTER_DOCS_DIR, safeName);
  const rel = path2.relative(TRANSPORTER_DOCS_DIR, fullPath);
  if (rel.startsWith("..") || path2.isAbsolute(rel)) {
    res.status(404).json({ message: "Document not found" });
    return;
  }
  if (fs5.existsSync(fullPath)) {
    res.sendFile(fullPath);
    return;
  }
  if (doc.storageBucket && doc.storagePath) {
    const cloudBuf = await downloadFromSupabaseBucket(doc.storageBucket, doc.storagePath);
    if (cloudBuf) {
      res.send(cloudBuf);
      return;
    }
  }
  res.status(404).json({ message: "Document file missing on disk and cloud storage" });
});
var clearingAgentSchema = z4.object({
  companyName: z4.string().trim().min(2).max(160),
  contactPerson: z4.string().trim().max(120).optional().nullable(),
  phone: z4.string().trim().max(30).optional().nullable(),
  email: z4.string().trim().email().optional().nullable().or(z4.literal("")),
  country: z4.string().trim().max(80).default("Uganda"),
  borderPosts: z4.string().trim().max(240).optional().nullable(),
  portsAirports: z4.string().trim().max(240).optional().nullable(),
  licenceNumber: z4.string().trim().max(80).optional().nullable(),
  licenceExpiry: z4.string().optional().nullable(),
  bankPaymentDetails: z4.string().trim().max(400).optional().nullable()
});
router4.get("/clearing-agents", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CLEARING_AGENT"), (req, res) => {
  const conditions = ["isActive = 1"];
  const params = [];
  if (req.user.role === "CLEARING_AGENT" && req.user.clearingAgentId) {
    conditions.push("id = ?");
    params.push(req.user.clearingAgentId);
  }
  const rows = db.prepare(
    `SELECT ca.*,
              (SELECT COUNT(*) FROM customs_cases cc WHERE cc.clearingAgentId = ca.id) as totalCases,
              (SELECT COUNT(*) FROM customs_cases cc WHERE cc.clearingAgentId = ca.id AND cc.status != 'CLEARED') as activeCases
       FROM clearing_agents ca
       WHERE ${conditions.join(" AND ")}
       ORDER BY ca.companyName ASC`
  ).all(...params);
  res.json({ data: rows });
});
router4.post("/clearing-agents", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = clearingAgentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid clearing agent details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  db.prepare(`
    INSERT INTO clearing_agents (id, companyName, contactPerson, phone, email, country, borderPosts, portsAirports, licenceNumber, licenceExpiry, bankPaymentDetails)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    d.companyName,
    d.contactPerson || null,
    d.phone || null,
    d.email || null,
    d.country,
    d.borderPosts || null,
    d.portsAirports || null,
    d.licenceNumber || null,
    d.licenceExpiry || null,
    d.bankPaymentDetails || null
  );
  const createdAgent = db.prepare("SELECT * FROM clearing_agents WHERE id = ?").get(id);
  void mirrorRowToSupabase("clearing_agents", createdAgent);
  logAudit({ userId: req.user.id, action: "CREATE_CLEARING_AGENT", entity: "ClearingAgent", entityId: id, ipAddress: getClientIp(req) });
  res.status(201).json(createdAgent);
});
router4.put("/clearing-agents/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "CLEARING_AGENT"), (req, res) => {
  if (req.user.role === "CLEARING_AGENT" && req.user.clearingAgentId !== req.params.id) {
    res.status(403).json({ message: "You may only update your own clearing agency profile." });
    return;
  }
  if (!db.prepare("SELECT id FROM clearing_agents WHERE id = ?").get(req.params.id)) {
    res.status(404).json({ message: "Clearing agency not found" });
    return;
  }
  const parsed = clearingAgentSchema.extend({ isActive: z4.boolean().optional() }).partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid clearing agency update", errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(
    ([k, v]) => v !== void 0 && !(k === "isActive" && req.user.role === "CLEARING_AGENT")
  );
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    db.prepare(`UPDATE clearing_agents SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => k === "isActive" ? v ? 1 : 0 : v === "" ? null : v),
      req.params.id
    );
  }
  const updatedAgent = db.prepare("SELECT * FROM clearing_agents WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("clearing_agents", updatedAgent);
  logAudit({ userId: req.user.id, action: "UPDATE_CLEARING_AGENT", entity: "ClearingAgent", entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updatedAgent);
});
var vehicleSchema = z4.object({
  transporterId: z4.string().min(1),
  registrationNo: z4.string().trim().min(3).max(30),
  type: z4.enum(VEHICLE_TYPES),
  capacityTonnes: z4.coerce.number().positive(),
  bodyType: z4.string().trim().max(80).optional().nullable(),
  make: z4.string().trim().max(60).optional().nullable(),
  model: z4.string().trim().max(60).optional().nullable(),
  year: z4.coerce.number().int().min(1980).max(2035).optional().nullable(),
  insuranceExpiry: z4.string().optional().nullable(),
  fitnessExpiry: z4.string().optional().nullable(),
  comesaPermitExpiry: z4.string().optional().nullable(),
  status: z4.enum(["AVAILABLE", "IN_TRANSIT", "MAINTENANCE", "OUT_OF_SERVICE"]).default("AVAILABLE")
});
router4.get("/vehicles", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN", "DRIVER"), (req, res) => {
  const { transporterId, search } = req.query;
  const conditions = ["v.isActive = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push("v.transporterId = ?");
    params.push(req.user.transporterId || "");
  } else if (transporterId) {
    conditions.push("v.transporterId = ?");
    params.push(transporterId);
  }
  if (search) {
    conditions.push("(v.registrationNo LIKE ? OR t.businessName LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  const rows = db.prepare(
    `SELECT v.*, t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus
       FROM vehicles v
       JOIN transporters t ON t.id = v.transporterId
       WHERE ${conditions.join(" AND ")}
       ORDER BY v.registrationNo ASC`
  ).all(...params);
  res.json({ data: rows });
});
router4.post("/vehicles", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const payload = {
    ...req.body,
    transporterId: req.user.role === "TRANSPORTER_ADMIN" ? req.user.transporterId : req.body.transporterId
  };
  const parsed = vehicleSchema.safeParse(payload);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid vehicle details \u2014 every vehicle must belong to a registered transporter.", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(d.transporterId)) {
    res.status(404).json({ message: "Selected transporter does not exist." });
    return;
  }
  const id = newId();
  try {
    db.prepare(`
      INSERT INTO vehicles (id, transporterId, registrationNo, type, capacityTonnes, bodyType, make, model, year, insuranceExpiry, fitnessExpiry, comesaPermitExpiry, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      d.transporterId,
      d.registrationNo.toUpperCase(),
      d.type,
      d.capacityTonnes,
      d.bodyType || null,
      d.make || null,
      d.model || null,
      d.year || null,
      d.insuranceExpiry || null,
      d.fitnessExpiry || null,
      d.comesaPermitExpiry || null,
      d.status
    );
    const createdVehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
    void mirrorRowToSupabase("vehicles", createdVehicle);
    logAudit({ userId: req.user.id, action: "CREATE_VEHICLE", entity: "Vehicle", entityId: id, ipAddress: getClientIp(req), metadata: { registrationNo: d.registrationNo, transporterId: d.transporterId } });
    res.status(201).json(createdVehicle);
  } catch {
    res.status(409).json({ message: "A vehicle with this registration number is already registered." });
  }
});
router4.put("/vehicles/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const existing = db.prepare("SELECT id, transporterId FROM vehicles WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Vehicle not found" });
    return;
  }
  if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== existing.transporterId) {
    res.status(403).json({ message: "You may only update your own vehicles." });
    return;
  }
  const parsed = vehicleSchema.omit({ transporterId: true }).extend({ isActive: z4.boolean().optional() }).partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid vehicle update", errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== void 0);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    try {
      db.prepare(`UPDATE vehicles SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([k, v]) => k === "isActive" ? v ? 1 : 0 : k === "registrationNo" && typeof v === "string" ? v.toUpperCase() : v === "" ? null : v),
        req.params.id
      );
    } catch {
      res.status(409).json({ message: "A vehicle with this registration number is already registered." });
      return;
    }
  }
  const updated = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("vehicles", updated);
  logAudit({ userId: req.user.id, action: "UPDATE_VEHICLE", entity: "Vehicle", entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updated);
});
var driverSchema = z4.object({
  transporterId: z4.string().min(1),
  vehicleId: z4.string().optional().nullable(),
  name: z4.string().trim().min(2).max(120),
  phone: z4.string().trim().min(7).max(30),
  licenseNo: z4.string().trim().min(3).max(60),
  licenseClass: z4.string().trim().max(40).optional().nullable(),
  licenseExpiry: z4.string().optional().nullable(),
  nationalIdOrPassport: z4.string().trim().max(60).optional().nullable(),
  country: z4.string().trim().max(80).default("Uganda"),
  emergencyContact: z4.string().trim().max(80).optional().nullable(),
  status: z4.enum(["AVAILABLE", "ON_TRIP", "OFF_DUTY", "INACTIVE"]).default("AVAILABLE")
});
router4.get("/drivers", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const { transporterId, search, includeInactive } = req.query;
  const conditions = includeInactive === "1" ? ["1 = 1"] : ["d.isActive = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push("d.transporterId = ?");
    params.push(req.user.transporterId || "");
  } else if (transporterId) {
    conditions.push("d.transporterId = ?");
    params.push(transporterId);
  }
  if (search) {
    conditions.push("(d.name LIKE ? OR d.phone LIKE ? OR d.licenseNo LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const rows = db.prepare(
    `SELECT d.*, t.businessName as transporterName,
              v.registrationNo as vehicleReg, v.type as vehicleType,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.driverId = d.id) as assignedLegsCount,
              (SELECT s.trackingNumber
               FROM shipment_legs l
               JOIN shipments s ON s.id = l.shipmentId
               WHERE l.driverId = d.id AND l.status IN ('ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'DELAYED')
               ORDER BY l.updatedAt DESC LIMIT 1) as currentTrackingNumber
       FROM drivers d
       JOIN transporters t ON t.id = d.transporterId
       LEFT JOIN vehicles v ON v.id = d.vehicleId
       WHERE ${conditions.join(" AND ")}
       ORDER BY d.name ASC`
  ).all(...params);
  res.json({ data: rows });
});
router4.post("/drivers", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const payload = {
    ...req.body,
    transporterId: req.user.role === "TRANSPORTER_ADMIN" ? req.user.transporterId : req.body.transporterId
  };
  const parsed = driverSchema.safeParse(payload);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid driver details \u2014 every driver must be linked to an independent transporter.", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM transporters WHERE id = ?").get(d.transporterId)) {
    res.status(404).json({ message: "Selected transporter does not exist." });
    return;
  }
  if (d.vehicleId) {
    const veh = db.prepare("SELECT id, transporterId FROM vehicles WHERE id = ?").get(d.vehicleId);
    if (!veh || veh.transporterId !== d.transporterId) {
      res.status(400).json({ message: "Assigned vehicle must belong to the selected transporter." });
      return;
    }
  }
  const id = newId();
  try {
    db.prepare(`
      INSERT INTO drivers (id, transporterId, vehicleId, name, phone, licenseNo, licenseClass, licenseExpiry, nationalIdOrPassport, country, emergencyContact, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      d.transporterId,
      d.vehicleId || null,
      d.name,
      d.phone,
      d.licenseNo,
      d.licenseClass || null,
      d.licenseExpiry || null,
      d.nationalIdOrPassport || null,
      d.country,
      d.emergencyContact || null,
      d.status
    );
    const createdDriver = db.prepare("SELECT * FROM drivers WHERE id = ?").get(id);
    void mirrorRowToSupabase("drivers", createdDriver);
    logAudit({ userId: req.user.id, action: "CREATE_DRIVER", entity: "Driver", entityId: id, ipAddress: getClientIp(req), metadata: { name: d.name, transporterId: d.transporterId } });
    res.status(201).json(createdDriver);
  } catch {
    res.status(409).json({ message: "A driver with this phone or driving permit number already exists." });
  }
});
router4.put("/drivers/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const existing = db.prepare("SELECT id, transporterId FROM drivers WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Driver not found" });
    return;
  }
  if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== existing.transporterId) {
    res.status(403).json({ message: "You may only update drivers belonging to your transporter company." });
    return;
  }
  const parsed = driverSchema.omit({ transporterId: true }).extend({ isActive: z4.boolean().optional() }).partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid driver update", errors: parsed.error.flatten() });
    return;
  }
  if (parsed.data.vehicleId) {
    const veh = db.prepare("SELECT id, transporterId FROM vehicles WHERE id = ?").get(parsed.data.vehicleId);
    if (!veh || veh.transporterId !== existing.transporterId) {
      res.status(400).json({ message: "Assigned vehicle must belong to the driver\u2019s transporter." });
      return;
    }
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== void 0);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    try {
      db.prepare(`UPDATE drivers SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([k, v]) => k === "isActive" ? v ? 1 : 0 : v === "" ? null : v),
        req.params.id
      );
    } catch {
      res.status(409).json({ message: "A driver with this phone or licence number already exists." });
      return;
    }
  }
  const updatedDriver = db.prepare("SELECT * FROM drivers WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("drivers", updatedDriver);
  logAudit({ userId: req.user.id, action: "UPDATE_DRIVER", entity: "Driver", entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updatedDriver);
});
router4.get("/routes", authenticate, (_req, res) => {
  res.json({ data: db.prepare("SELECT * FROM routes WHERE isActive = 1 ORDER BY isCrossBorder DESC, name ASC").all() });
});
router4.post("/routes", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = z4.object({
    name: z4.string().trim().min(2).max(160),
    originCity: z4.string().trim().min(2).max(100),
    originCountry: z4.string().trim().min(2).max(80).default("Uganda"),
    originPortAirport: z4.string().trim().max(140).optional().nullable(),
    transitCountries: z4.string().trim().max(180).optional().nullable(),
    borderPosts: z4.string().trim().max(180).optional().nullable(),
    destCity: z4.string().trim().min(2).max(100),
    destCountry: z4.string().trim().min(2).max(80).default("Uganda"),
    destPortAirport: z4.string().trim().max(140).optional().nullable(),
    defaultMode: z4.enum(["ROAD", "SEA", "AIR", "MULTIMODAL"]).default("ROAD"),
    distanceKm: z4.coerce.number().positive().optional().nullable(),
    estimatedDays: z4.coerce.number().int().positive().optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid route data", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  const isCrossBorder = d.originCountry.toLowerCase() !== d.destCountry.toLowerCase() ? 1 : 0;
  db.prepare(`
    INSERT INTO routes (id, name, originCity, originCountry, originPortAirport, transitCountries, borderPosts, destCity, destCountry, destPortAirport, defaultMode, distanceKm, estimatedDays, isCrossBorder)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    d.name,
    d.originCity,
    d.originCountry,
    d.originPortAirport || null,
    d.transitCountries || null,
    d.borderPosts || null,
    d.destCity,
    d.destCountry,
    d.destPortAirport || null,
    d.defaultMode,
    d.distanceKm ?? null,
    d.estimatedDays ?? null,
    isCrossBorder
  );
  const createdRoute = db.prepare("SELECT * FROM routes WHERE id = ?").get(id);
  void mirrorRowToSupabase("routes", createdRoute);
  res.status(201).json(createdRoute);
});
router4.get("/goods", authenticate, (_req, res) => {
  res.json({ data: db.prepare("SELECT * FROM goods_types ORDER BY name ASC").all() });
});
router4.get("/rates", authenticate, (_req, res) => {
  const rows = db.prepare(
    `SELECT fr.*, r.name as routeName, r.originCity, r.originCountry, r.destCity, r.destCountry
       FROM freight_rates fr
       JOIN routes r ON r.id = fr.routeId
       WHERE fr.isActive = 1
       ORDER BY r.name ASC`
  ).all();
  res.json({ data: rows });
});
router4.post("/rates", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"), (req, res) => {
  const parsed = z4.object({
    routeId: z4.string().min(1),
    transportMode: z4.enum(["ROAD", "SEA", "AIR", "MULTIMODAL"]).default("ROAD"),
    vehicleType: z4.string().optional().nullable(),
    pricingModel: z4.enum(["FLAT", "PER_TONNE", "PER_KG", "PER_CBM"]).default("FLAT"),
    rateAmount: z4.coerce.number().positive(),
    currency: z4.enum(CURRENCIES).default("UGX"),
    notes: z4.string().trim().max(300).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid freight rate", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM routes WHERE id = ?").get(d.routeId)) {
    res.status(404).json({ message: "Selected route does not exist." });
    return;
  }
  const id = newId();
  db.prepare(`
    INSERT INTO freight_rates (id, routeId, transportMode, vehicleType, pricingModel, rateAmount, currency, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, d.routeId, d.transportMode, d.vehicleType || null, d.pricingModel, d.rateAmount, d.currency, d.notes || null);
  const createdRate = db.prepare("SELECT * FROM freight_rates WHERE id = ?").get(id);
  void mirrorRowToSupabase("freight_rates", createdRate);
  res.status(201).json(createdRate);
});
router4.get("/roles", authenticate, (_req, res) => {
  res.json({ data: db.prepare("SELECT * FROM roles ORDER BY code ASC").all() });
});
router4.get("/users", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), (_req, res) => {
  const rows = db.prepare(
    `SELECT u.id, u.name, u.email, u.role, u.phone, u.isActive, u.mustChangePassword,
              u.customerId, u.transporterId, u.driverId, u.clearingAgentId, u.createdAt,
              c.companyName as customerName, c.customerCode as customerCode,
              t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              d.name as driverProfileName, ca.companyName as clearingAgentName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN drivers d ON d.id = u.driverId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       ORDER BY u.createdAt DESC`
  ).all();
  res.json({ data: rows });
});
router4.post("/users", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), async (req, res) => {
  const parsed = z4.object({
    name: z4.string().trim().min(2).max(100),
    email: z4.string().trim().email().toLowerCase(),
    password: z4.string().min(10).max(128),
    role: z4.enum(USER_ROLES),
    phone: z4.string().trim().max(30).optional().nullable(),
    customerId: z4.string().optional().nullable(),
    transporterId: z4.string().optional().nullable(),
    driverId: z4.string().optional().nullable(),
    clearingAgentId: z4.string().optional().nullable(),
    mustChangePassword: z4.boolean().default(true)
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid user details \u2014 strong password (10+ chars) required.", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (req.user.role !== "SUPER_ADMIN" && d.role === "SUPER_ADMIN") {
    res.status(403).json({ message: "Only Super Administrators can assign the SUPER_ADMIN role." });
    return;
  }
  const pwErr = validatePasswordStrength(d.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }
  if (d.role === "CUSTOMER" && !d.customerId) {
    res.status(422).json({ message: "CUSTOMER accounts must be linked to a Customer profile." });
    return;
  }
  if (d.role === "TRANSPORTER_ADMIN" && !d.transporterId) {
    res.status(422).json({ message: "TRANSPORTER_ADMIN accounts must be linked to a Transporter company." });
    return;
  }
  if (d.role === "DRIVER" && !d.driverId) {
    res.status(422).json({ message: "DRIVER accounts must be linked to a registered Driver profile." });
    return;
  }
  if (d.role === "CLEARING_AGENT" && !d.clearingAgentId) {
    res.status(422).json({ message: "CLEARING_AGENT accounts must be linked to a Clearing Agent partner." });
    return;
  }
  if (d.customerId && !db.prepare("SELECT id FROM customers WHERE id = ?").get(d.customerId)) {
    res.status(422).json({ message: "Linked Customer profile does not exist." });
    return;
  }
  if (d.transporterId && !db.prepare("SELECT id FROM transporters WHERE id = ?").get(d.transporterId)) {
    res.status(422).json({ message: "Linked Transporter profile does not exist." });
    return;
  }
  if (d.clearingAgentId && !db.prepare("SELECT id FROM clearing_agents WHERE id = ?").get(d.clearingAgentId)) {
    res.status(422).json({ message: "Linked Clearing Agent profile does not exist." });
    return;
  }
  let resolvedTransporterId = d.transporterId || null;
  if (d.driverId) {
    const drv = db.prepare("SELECT transporterId FROM drivers WHERE id = ?").get(d.driverId);
    if (!drv) {
      res.status(422).json({ message: "Linked Driver profile does not exist." });
      return;
    }
    resolvedTransporterId = drv.transporterId;
  }
  const existingUser = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(d.email);
  if (existingUser) {
    res.status(409).json({ message: "A user with this email already exists." });
    return;
  }
  const cleanPhone = d.phone?.trim() || null;
  const id = newId();
  const hashed = await hashPassword(d.password);
  const supabaseUserId = await createSupabaseAuthUserIfConfigured({
    email: d.email,
    password: d.password,
    name: d.name,
    phone: cleanPhone,
    role: d.role
  });
  try {
    db.prepare(`
      INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, customerId, transporterId, driverId, clearingAgentId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)
    `).run(
      id,
      supabaseUserId,
      d.name,
      d.email,
      hashed,
      d.role,
      cleanPhone,
      d.customerId || null,
      resolvedTransporterId,
      d.driverId || null,
      d.clearingAgentId || null,
      d.mustChangePassword ? 1 : 0
    );
    void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(id));
    logAudit({ userId: req.user.id, action: "CREATE_USER", entity: "User", entityId: id, ipAddress: getClientIp(req), metadata: { email: d.email, role: d.role } });
    res.status(201).json(db.prepare("SELECT id, supabaseUserId, name, email, role, phone, customerId, transporterId, driverId, clearingAgentId, isActive, mustChangePassword, createdAt FROM users WHERE id = ?").get(id));
  } catch {
    res.status(409).json({ message: "A user with this email already exists." });
  }
});
router4.put("/users/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), async (req, res) => {
  const parsed = z4.object({
    name: z4.string().trim().min(2).max(100).optional(),
    email: z4.string().trim().email().toLowerCase().optional(),
    role: z4.enum(USER_ROLES).optional(),
    phone: z4.string().trim().max(30).optional().nullable(),
    customerId: z4.string().optional().nullable(),
    transporterId: z4.string().optional().nullable(),
    driverId: z4.string().optional().nullable(),
    clearingAgentId: z4.string().optional().nullable(),
    isActive: z4.boolean().optional(),
    newPassword: z4.string().min(10).max(128).optional().or(z4.literal(""))
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid user update payload", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const target = db.prepare("SELECT id, supabaseUserId, role, email, customerId, transporterId, driverId, clearingAgentId FROM users WHERE id = ?").get(req.params.id);
  if (!target) {
    res.status(404).json({ message: "User not found" });
    return;
  }
  if (req.user.role !== "SUPER_ADMIN" && (target.role === "SUPER_ADMIN" || d.role === "SUPER_ADMIN")) {
    res.status(403).json({ message: "Only Super Administrators can modify SUPER_ADMIN accounts." });
    return;
  }
  if (req.params.id === req.user.id && d.isActive === false) {
    res.status(400).json({ message: "You cannot deactivate your own active account." });
    return;
  }
  if (target.role === "SUPER_ADMIN" && (d.role && d.role !== "SUPER_ADMIN" || d.isActive === false)) {
    const remainingAdmins = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND isActive = 1 AND id <> ?`).get(target.id).c;
    if (remainingAdmins === 0) {
      res.status(400).json({ message: "At least one active Super Administrator account must remain." });
      return;
    }
  }
  const nextRole = d.role ?? target.role;
  const normalizeLink = (incoming, current) => incoming === void 0 ? current : incoming && incoming.trim() ? incoming.trim() : null;
  let nextCustomerId = normalizeLink(d.customerId, target.customerId);
  let nextTransporterId = normalizeLink(d.transporterId, target.transporterId);
  let nextDriverId = normalizeLink(d.driverId, target.driverId);
  let nextClearingAgentId = normalizeLink(d.clearingAgentId, target.clearingAgentId);
  if (d.role && d.role !== target.role) {
    if (nextRole !== "CUSTOMER" && d.customerId === void 0) nextCustomerId = null;
    if (nextRole !== "TRANSPORTER_ADMIN" && nextRole !== "DRIVER" && d.transporterId === void 0) nextTransporterId = null;
    if (nextRole !== "DRIVER" && d.driverId === void 0) nextDriverId = null;
    if (nextRole !== "CLEARING_AGENT" && d.clearingAgentId === void 0) nextClearingAgentId = null;
  }
  if (nextRole === "CUSTOMER" && !nextCustomerId) {
    res.status(422).json({ message: "CUSTOMER accounts must be linked to a Customer profile." });
    return;
  }
  if (nextRole === "TRANSPORTER_ADMIN" && !nextTransporterId) {
    res.status(422).json({ message: "TRANSPORTER_ADMIN accounts must be linked to a Transporter company." });
    return;
  }
  if (nextRole === "DRIVER" && !nextDriverId) {
    res.status(422).json({ message: "DRIVER accounts must be linked to a registered Driver profile." });
    return;
  }
  if (nextRole === "CLEARING_AGENT" && !nextClearingAgentId) {
    res.status(422).json({ message: "CLEARING_AGENT accounts must be linked to a Clearing Agent partner." });
    return;
  }
  if (nextCustomerId && !db.prepare("SELECT id FROM customers WHERE id = ?").get(nextCustomerId)) {
    res.status(422).json({ message: "Linked Customer profile does not exist." });
    return;
  }
  if (nextTransporterId && !db.prepare("SELECT id FROM transporters WHERE id = ?").get(nextTransporterId)) {
    res.status(422).json({ message: "Linked Transporter profile does not exist." });
    return;
  }
  if (nextClearingAgentId && !db.prepare("SELECT id FROM clearing_agents WHERE id = ?").get(nextClearingAgentId)) {
    res.status(422).json({ message: "Linked Clearing Agent profile does not exist." });
    return;
  }
  if (nextDriverId) {
    const drv = db.prepare("SELECT transporterId FROM drivers WHERE id = ?").get(nextDriverId);
    if (!drv) {
      res.status(422).json({ message: "Linked Driver profile does not exist." });
      return;
    }
    nextTransporterId = drv.transporterId;
  }
  if (d.email && d.email !== target.email.toLowerCase()) {
    const emailConflict = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?) AND id <> ?").get(d.email, target.id);
    if (emailConflict) {
      res.status(409).json({ message: "A user with this email already exists." });
      return;
    }
  }
  const updates = [];
  if (d.name !== void 0) updates.push(["name", d.name]);
  if (d.email !== void 0) updates.push(["email", d.email]);
  if (d.role !== void 0) updates.push(["role", d.role]);
  if (d.phone !== void 0) updates.push(["phone", d.phone?.trim() || null]);
  if (d.isActive !== void 0) updates.push(["isActive", d.isActive ? 1 : 0]);
  if (nextCustomerId !== target.customerId) updates.push(["customerId", nextCustomerId]);
  if (nextTransporterId !== target.transporterId) updates.push(["transporterId", nextTransporterId]);
  if (nextDriverId !== target.driverId) updates.push(["driverId", nextDriverId]);
  if (nextClearingAgentId !== target.clearingAgentId) updates.push(["clearingAgentId", nextClearingAgentId]);
  let passwordReset = false;
  if (d.newPassword && d.newPassword.trim()) {
    const pwErr = validatePasswordStrength(d.newPassword);
    if (pwErr) {
      res.status(422).json({ message: pwErr });
      return;
    }
    const hashed = await hashPassword(d.newPassword);
    updates.push(["password", hashed]);
    updates.push(["mustChangePassword", 0]);
    updates.push(["failedLoginAttempts", 0]);
    updates.push(["lockedUntil", null]);
    passwordReset = true;
  }
  if (updates.length > 0) {
    const sets = updates.map(([col]) => `${col} = ?`).join(", ");
    const bumpVersion = d.isActive === false || d.role !== void 0 && d.role !== target.role || d.email !== void 0 && d.email !== target.email.toLowerCase() || passwordReset ? ", tokenVersion = tokenVersion + 1" : "";
    db.prepare(`UPDATE users SET ${sets}${bumpVersion}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...updates.map(([, val]) => val),
      req.params.id
    );
  }
  if (target.supabaseUserId && (d.email !== void 0 || passwordReset || d.isActive !== void 0 || d.name !== void 0 || d.role !== void 0)) {
    void updateSupabaseAuthUserIfConfigured({
      supabaseUserId: target.supabaseUserId,
      email: d.email,
      password: passwordReset ? d.newPassword : void 0,
      name: d.name,
      role: d.role,
      isActive: d.isActive
    });
  }
  void mirrorRowToSupabase("users", db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id));
  logAudit({
    userId: req.user.id,
    action: "UPDATE_USER",
    entity: "User",
    entityId: req.params.id,
    ipAddress: getClientIp(req),
    metadata: {
      name: d.name,
      email: d.email,
      role: d.role,
      isActive: d.isActive,
      passwordReset
    }
  });
  const updatedRow = db.prepare(
    `SELECT u.id, u.supabaseUserId, u.name, u.email, u.role, u.phone, u.isActive, u.mustChangePassword,
              u.customerId, u.transporterId, u.driverId, u.clearingAgentId, u.createdAt,
              c.companyName as customerName, t.businessName as transporterName,
              d.name as driverProfileName, ca.companyName as clearingAgentName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN drivers d ON d.id = u.driverId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       WHERE u.id = ?`
  ).get(req.params.id);
  res.json(updatedRow);
});
var network_default = router4;

// server/routes/procurement.ts
import { Router as Router5 } from "express";
import { z as z5 } from "zod";
var router5 = Router5();
var quotationSchema = z5.object({
  customerId: z5.string().optional(),
  routeId: z5.string().optional().nullable(),
  shipmentMode: z5.enum(SHIPMENT_MODES).default("ROAD"),
  cargoScope: z5.enum(CARGO_SCOPES).default("CROSS_BORDER"),
  originCity: z5.string().trim().min(2).max(100),
  originCountry: z5.string().trim().min(2).max(80).default("Kenya"),
  originPortAirport: z5.string().trim().max(140).optional().nullable(),
  destCity: z5.string().trim().min(2).max(100),
  destCountry: z5.string().trim().min(2).max(80).default("Uganda"),
  destPortAirport: z5.string().trim().max(140).optional().nullable(),
  deliveryAddress: z5.string().trim().max(240).optional().nullable(),
  cargoDescription: z5.string().trim().min(2).max(400),
  weightKg: z5.coerce.number().positive().optional().nullable(),
  volumeCbm: z5.coerce.number().positive().optional().nullable(),
  freightAmount: z5.coerce.number().min(0).default(0),
  customsHandling: z5.coerce.number().min(0).default(0),
  handlingStorage: z5.coerce.number().min(0).default(0),
  otherCharges: z5.coerce.number().min(0).default(0),
  vatRate: z5.coerce.number().min(0).max(50).default(0),
  currency: z5.enum(CURRENCIES).default("UGX"),
  exchangeRate: z5.coerce.number().positive().default(1),
  validUntil: z5.string().optional().nullable(),
  notes: z5.string().trim().max(800).optional().nullable()
});
router5.get("/quotations", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CUSTOMER"), (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "CUSTOMER") {
    conditions.push("q.customerId = ?");
    params.push(req.user.customerId || "");
  }
  const rows = db.prepare(
    `SELECT q.*, c.companyName as customerName, c.customerCode, c.contactPerson as customerContact, c.phone as customerPhone, c.email as customerEmail, c.address as customerAddress
       FROM customer_quotations q
       JOIN customers c ON c.id = q.customerId
       WHERE ${conditions.join(" AND ")}
       ORDER BY q.createdAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router5.get("/quotations/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CUSTOMER"), (req, res) => {
  const row = db.prepare(
    `SELECT q.*, c.companyName as customerName, c.customerCode, c.contactPerson as customerContact, c.phone as customerPhone, c.email as customerEmail, c.address as customerAddress, c.tin as customerTin
       FROM customer_quotations q
       JOIN customers c ON c.id = q.customerId
       WHERE q.id = ?`
  ).get(req.params.id);
  if (!row) {
    res.status(404).json({ message: "Quotation not found" });
    return;
  }
  if (req.user.role === "CUSTOMER" && row.customerId !== req.user.customerId) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  res.json(row);
});
router5.post("/quotations", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CUSTOMER"), (req, res) => {
  const parsed = quotationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid quotation details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const isCustomer = req.user.role === "CUSTOMER";
  const customerId = isCustomer ? req.user.customerId : d.customerId;
  if (!customerId) {
    res.status(422).json({ message: "Customer is required." });
    return;
  }
  if (!db.prepare("SELECT id FROM customers WHERE id = ?").get(customerId)) {
    res.status(404).json({ message: "Selected customer does not exist." });
    return;
  }
  if (d.routeId && !db.prepare("SELECT id FROM routes WHERE id = ?").get(d.routeId)) {
    res.status(422).json({ message: "Selected route does not exist." });
    return;
  }
  const subtotal = isCustomer ? 0 : d.freightAmount + d.customsHandling + d.handlingStorage + d.otherCharges;
  const vatAmount = isCustomer ? 0 : Math.round(subtotal * d.vatRate / 100);
  const totalAmount = subtotal + vatAmount;
  const fx = computeUgxAmount(totalAmount, d.currency, d.exchangeRate);
  const id = newId();
  const quoteNumber = generateCode("BCL-QT");
  const status = isCustomer ? "REQUESTED" : "SENT";
  db.prepare(`
    INSERT INTO customer_quotations (
      id, quoteNumber, customerId, routeId, shipmentMode, cargoScope,
      originCity, originCountry, originPortAirport, destCity, destCountry, destPortAirport,
      deliveryAddress, cargoDescription, weightKg, volumeCbm,
      freightAmount, customsHandling, handlingStorage, otherCharges, vatRate, vatAmount, totalAmount,
      currency, exchangeRate, convertedAmountUgx, conversionDate, status, validUntil, notes, requestedById
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    quoteNumber,
    customerId,
    d.routeId || null,
    d.shipmentMode,
    d.cargoScope,
    d.originCity,
    d.originCountry,
    d.originPortAirport || null,
    d.destCity,
    d.destCountry,
    d.destPortAirport || null,
    d.deliveryAddress || null,
    d.cargoDescription,
    d.weightKg ?? null,
    d.volumeCbm ?? null,
    isCustomer ? 0 : d.freightAmount,
    isCustomer ? 0 : d.customsHandling,
    isCustomer ? 0 : d.handlingStorage,
    isCustomer ? 0 : d.otherCharges,
    isCustomer ? 0 : d.vatRate,
    vatAmount,
    totalAmount,
    fx.currency,
    fx.exchangeRate,
    fx.convertedAmountUgx,
    fx.conversionDate,
    status,
    d.validUntil || null,
    d.notes || null,
    req.user.id
  );
  dispatchNotification({
    eventType: "QUOTATION_READY",
    title: isCustomer ? `Quotation Requested: ${quoteNumber}` : `Freight Quotation Ready: ${quoteNumber}`,
    message: `${d.originCity} \u2192 ${d.destCity} (${d.shipmentMode})`,
    entityType: "CustomerQuotation",
    entityId: id,
    customerId: isCustomer ? void 0 : customerId,
    recipientRoles: isCustomer ? ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"] : void 0,
    requestedExternalChannels: ["EMAIL"]
  });
  const createdQuote = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(id);
  void mirrorRowToSupabase("customer_quotations", createdQuote);
  logAudit({ userId: req.user.id, action: "CREATE_QUOTATION", entity: "CustomerQuotation", entityId: id, ipAddress: getClientIp(req), metadata: { quoteNumber, status } });
  res.status(201).json(createdQuote);
});
router5.patch("/quotations/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CUSTOMER"), (req, res) => {
  const existing = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Quotation not found" });
    return;
  }
  if (req.user.role === "CUSTOMER") {
    if (existing.customerId !== req.user.customerId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }
    const status = req.body.status === "ACCEPTED" || req.body.status === "REJECTED" ? req.body.status : null;
    if (!status) {
      res.status(400).json({ message: "Customers can only accept or reject a sent quotation." });
      return;
    }
    if (existing.status !== "SENT") {
      res.status(422).json({ message: `Only SENT quotations can be accepted or rejected (current status: ${String(existing.status)}).` });
      return;
    }
    if (status === "ACCEPTED") {
      if (Number(existing.totalAmount || 0) <= 0) {
        res.status(422).json({ message: "Quotation has not been priced yet and cannot be accepted." });
        return;
      }
      if (existing.validUntil && String(existing.validUntil).slice(0, 10) < (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) {
        res.status(422).json({ message: "This quotation has expired. Please request a revised quote." });
        return;
      }
    }
    db.prepare(`UPDATE customer_quotations SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(status, req.params.id);
    const updatedCustomerQuote = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(req.params.id);
    void mirrorRowToSupabase("customer_quotations", updatedCustomerQuote);
    res.json(updatedCustomerQuote);
    return;
  }
  if (existing.status === "CONVERTED") {
    res.status(409).json({ message: "Converted quotations are locked; update the converted shipment or invoice instead." });
    return;
  }
  const parsed = z5.object({
    freightAmount: z5.coerce.number().min(0).optional(),
    customsHandling: z5.coerce.number().min(0).optional(),
    handlingStorage: z5.coerce.number().min(0).optional(),
    otherCharges: z5.coerce.number().min(0).optional(),
    vatRate: z5.coerce.number().min(0).max(50).optional(),
    currency: z5.enum(CURRENCIES).optional(),
    exchangeRate: z5.coerce.number().positive().optional(),
    status: z5.enum(["REQUESTED", "DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CONVERTED"]).optional(),
    validUntil: z5.string().optional().nullable(),
    notes: z5.string().optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid quotation update" });
    return;
  }
  const d = parsed.data;
  const freight = d.freightAmount ?? Number(existing.freightAmount || 0);
  const customs = d.customsHandling ?? Number(existing.customsHandling || 0);
  const handling = d.handlingStorage ?? Number(existing.handlingStorage || 0);
  const other = d.otherCharges ?? Number(existing.otherCharges || 0);
  const vatRate = d.vatRate ?? Number(existing.vatRate || 0);
  const subtotal = freight + customs + handling + other;
  const vatAmount = Math.round(subtotal * vatRate / 100);
  const totalAmount = subtotal + vatAmount;
  const fx = computeUgxAmount(totalAmount, d.currency || String(existing.currency || "UGX"), d.exchangeRate ?? Number(existing.exchangeRate || 1));
  db.prepare(`
    UPDATE customer_quotations
    SET freightAmount = ?, customsHandling = ?, handlingStorage = ?, otherCharges = ?,
        vatRate = ?, vatAmount = ?, totalAmount = ?, currency = ?, exchangeRate = ?,
        convertedAmountUgx = ?, conversionDate = ?, status = ?, validUntil = COALESCE(?, validUntil),
        notes = COALESCE(?, notes), updatedAt = datetime('now')
    WHERE id = ?
  `).run(
    freight,
    customs,
    handling,
    other,
    vatRate,
    vatAmount,
    totalAmount,
    fx.currency,
    fx.exchangeRate,
    fx.convertedAmountUgx,
    fx.conversionDate,
    d.status || String(existing.status),
    d.validUntil ?? null,
    d.notes ?? null,
    req.params.id
  );
  if (d.status === "SENT") {
    dispatchNotification({
      eventType: "QUOTATION_READY",
      title: `Quotation Priced & Ready: ${existing.quoteNumber}`,
      message: `Total quoted: ${fx.currency} ${totalAmount.toLocaleString()}.`,
      entityType: "CustomerQuotation",
      entityId: req.params.id,
      customerId: String(existing.customerId),
      requestedExternalChannels: ["EMAIL"]
    });
  }
  const updatedQuote = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("customer_quotations", updatedQuote);
  res.json(updatedQuote);
});
router5.post("/quotations/:id/convert", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"), (req, res) => {
  const qt = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(req.params.id);
  if (!qt) {
    res.status(404).json({ message: "Quotation not found" });
    return;
  }
  if (qt.status === "CONVERTED") {
    res.status(409).json({ message: "This quotation has already been converted into a shipment." });
    return;
  }
  if (qt.status === "REJECTED" || qt.status === "EXPIRED") {
    res.status(422).json({ message: `Cannot convert a ${String(qt.status).toLowerCase()} quotation into a shipment.` });
    return;
  }
  const shipmentId = newId();
  const shipmentNumber = generateCode("SHP");
  const trackingNumber = generateTrackingNumber();
  const extraCharges = Number(qt.customsHandling || 0) + Number(qt.handlingStorage || 0) + Number(qt.otherCharges || 0);
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO shipments (
        id, shipmentNumber, trackingNumber, customerId, customerQuotationId, routeId, shipmentMode, cargoScope,
        cargoDescription, originCountry, originCity, originPortAirport, destCountry, destCity, destPortAirport,
        deliveryAddress, weightKg, volumeCbm, agreedCustomerRevenue, additionalCharges, currency, exchangeRate, convertedRevenueUgx,
        conversionDate, status, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
    `).run(
      shipmentId,
      shipmentNumber,
      trackingNumber,
      qt.customerId,
      qt.id,
      qt.routeId || null,
      qt.shipmentMode || "ROAD",
      qt.cargoScope || "CROSS_BORDER",
      qt.cargoDescription || "Quoted Cargo",
      qt.originCountry,
      qt.originCity,
      qt.originPortAirport || null,
      qt.destCountry,
      qt.destCity,
      qt.destPortAirport || null,
      qt.deliveryAddress || null,
      qt.weightKg ?? null,
      qt.volumeCbm ?? null,
      qt.freightAmount || qt.totalAmount,
      extraCharges,
      qt.currency,
      qt.exchangeRate,
      qt.convertedAmountUgx,
      qt.conversionDate,
      `Converted from quotation ${qt.quoteNumber}`,
      req.user.id
    );
    db.prepare(`
      INSERT INTO shipment_legs (id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry, status)
      VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'PLANNED')
    `).run(
      newId(),
      shipmentId,
      qt.shipmentMode === "MULTIMODAL" ? "ROAD" : qt.shipmentMode,
      qt.originPortAirport || qt.originCity,
      qt.originCountry,
      qt.deliveryAddress || qt.destCity,
      qt.destCountry
    );
    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, previousStatus, status, location, city, country, notes, isPublic, recordedById)
      VALUES (?, ?, NULL, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
    `).run(newId(), shipmentId, `${qt.originCity} Coordination Desk`, qt.originCity, qt.originCountry, `Booked from quotation ${qt.quoteNumber}`, req.user.id);
    db.prepare(`UPDATE customer_quotations SET status = 'CONVERTED', updatedAt = datetime('now') WHERE id = ?`).run(qt.id);
  });
  tx();
  const createdShipment = db.prepare("SELECT * FROM shipments WHERE id = ?").get(shipmentId);
  const createdLegs = db.prepare("SELECT * FROM shipment_legs WHERE shipmentId = ?").all(shipmentId);
  const createdEvents = db.prepare("SELECT * FROM tracking_events WHERE shipmentId = ?").all(shipmentId);
  const convertedQuote = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(qt.id);
  void mirrorRowToSupabase("shipments", createdShipment);
  void mirrorRowToSupabase("customer_quotations", convertedQuote);
  if (createdLegs.length > 0) void mirrorRowsToSupabase("shipment_legs", createdLegs);
  if (createdEvents.length > 0) void mirrorRowsToSupabase("tracking_events", createdEvents);
  logAudit({ userId: req.user.id, action: "CONVERT_QUOTATION", entity: "Shipment", entityId: shipmentId, ipAddress: getClientIp(req), metadata: { quoteNumber: qt.quoteNumber } });
  res.status(201).json(createdShipment);
});
router5.post("/quotations/:id/create-invoice", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"), (req, res) => {
  const qt = db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(req.params.id);
  if (!qt) {
    res.status(404).json({ message: "Quotation not found" });
    return;
  }
  if (qt.status === "REJECTED" || qt.status === "EXPIRED") {
    res.status(422).json({ message: `Cannot create an invoice from a ${String(qt.status).toLowerCase()} quotation.` });
    return;
  }
  let existingShipment = db.prepare("SELECT id, trackingNumber FROM shipments WHERE customerQuotationId = ? ORDER BY createdAt DESC LIMIT 1").get(req.params.id);
  const existingInvoice = existingShipment ? db.prepare(`SELECT id, invoiceNumber FROM customer_invoices WHERE shipmentId = ? AND status != 'CANCELLED' LIMIT 1`).get(existingShipment.id) : void 0;
  if (existingInvoice) {
    res.status(409).json({ message: `Invoice ${existingInvoice.invoiceNumber} has already been created for this quotation.` });
    return;
  }
  const invoiceId = newId();
  const invoiceNumber = generateCode("INV");
  const invoiceDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const dueDate = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  const currency = String(qt.currency || "UGX");
  const exchangeRate = Number(qt.exchangeRate || 1);
  const freight = Number(qt.freightAmount || 0);
  const customsHandling = Number(qt.customsHandling || 0);
  const handlingStorage = Number(qt.handlingStorage || 0);
  const otherCharges = Number(qt.otherCharges || 0);
  const subtotal = freight + customsHandling + handlingStorage + otherCharges;
  const vatRate = Number(qt.vatRate || 0);
  const vatAmount = Number(qt.vatAmount || 0);
  const totalAmount = Number(qt.totalAmount || subtotal + vatAmount);
  if (totalAmount <= 0) {
    res.status(422).json({ message: "Price this quotation above zero before creating an invoice." });
    return;
  }
  const fx = computeUgxAmount(totalAmount, currency, exchangeRate);
  const tx = db.transaction(() => {
    if (!existingShipment) {
      const shipmentId = newId();
      const shipmentNumber = generateCode("SHP");
      const trackingNumber = generateTrackingNumber();
      db.prepare(`
        INSERT INTO shipments (
          id, shipmentNumber, trackingNumber, customerId, customerQuotationId, routeId, shipmentMode, cargoScope,
          cargoDescription, originCountry, originCity, originPortAirport, destCountry, destCity, destPortAirport,
          deliveryAddress, weightKg, volumeCbm, agreedCustomerRevenue, additionalCharges, currency, exchangeRate, convertedRevenueUgx,
          conversionDate, status, notes, createdById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
      `).run(
        shipmentId,
        shipmentNumber,
        trackingNumber,
        qt.customerId,
        qt.id,
        qt.routeId || null,
        qt.shipmentMode || "ROAD",
        qt.cargoScope || "CROSS_BORDER",
        qt.cargoDescription || "Quoted Cargo",
        qt.originCountry,
        qt.originCity,
        qt.originPortAirport || null,
        qt.destCountry,
        qt.destCity,
        qt.destPortAirport || null,
        qt.deliveryAddress || null,
        qt.weightKg ?? null,
        qt.volumeCbm ?? null,
        freight || totalAmount,
        customsHandling + handlingStorage + otherCharges,
        currency,
        exchangeRate,
        fx.convertedAmountUgx,
        fx.conversionDate,
        `Booked & invoiced from quotation ${qt.quoteNumber}`,
        req.user.id
      );
      db.prepare(`
        INSERT INTO shipment_legs (id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry, status)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'PLANNED')
      `).run(
        newId(),
        shipmentId,
        qt.shipmentMode === "MULTIMODAL" ? "ROAD" : qt.shipmentMode,
        qt.originPortAirport || qt.originCity,
        qt.originCountry,
        qt.deliveryAddress || qt.destCity,
        qt.destCountry
      );
      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, previousStatus, status, location, city, country, notes, isPublic, recordedById)
        VALUES (?, ?, NULL, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
      `).run(newId(), shipmentId, `${qt.originCity} Coordination Desk`, qt.originCity, qt.originCountry, `Booked from quotation ${qt.quoteNumber}`, req.user.id);
      existingShipment = { id: shipmentId, trackingNumber };
    }
    db.prepare(`
      INSERT INTO customer_invoices (
        id, invoiceNumber, shipmentId, customerId, subtotal, vatRate, vatAmount, creditNotesTotal,
        totalAmount, paidAmount, balanceDue, currency, exchangeRate, convertedTotalUgx, conversionDate,
        status, invoiceDate, dueDate, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?)
    `).run(
      invoiceId,
      invoiceNumber,
      existingShipment.id,
      qt.customerId,
      subtotal,
      vatRate,
      vatAmount,
      totalAmount,
      totalAmount,
      currency,
      exchangeRate,
      fx.convertedAmountUgx,
      fx.conversionDate,
      invoiceDate,
      dueDate,
      `Generated from quotation ${qt.quoteNumber}`,
      req.user.id
    );
    const insertItem = db.prepare(`
      INSERT INTO customer_invoice_items (id, invoiceId, description, quantity, unitPrice, lineTotal)
      VALUES (?, ?, ?, 1, ?, ?)
    `);
    if (freight > 0) insertItem.run(newId(), invoiceId, `Freight Charge (${qt.originCity} -> ${qt.destCity})`, freight, freight);
    if (customsHandling > 0) insertItem.run(newId(), invoiceId, "Customs Clearance & Handling", customsHandling, customsHandling);
    if (handlingStorage > 0) insertItem.run(newId(), invoiceId, "Storage & Terminal Handling", handlingStorage, handlingStorage);
    if (otherCharges > 0) insertItem.run(newId(), invoiceId, "Additional Logistics Charges", otherCharges, otherCharges);
    if (freight === 0 && customsHandling === 0 && handlingStorage === 0 && otherCharges === 0) {
      insertItem.run(newId(), invoiceId, String(qt.cargoDescription || "Freight Services"), totalAmount, totalAmount);
    }
    db.prepare(`UPDATE customer_quotations SET status = 'CONVERTED', updatedAt = datetime('now') WHERE id = ?`).run(qt.id);
  });
  tx();
  const createdInvoice = db.prepare("SELECT * FROM customer_invoices WHERE id = ?").get(invoiceId);
  void mirrorRowToSupabase("customer_invoices", createdInvoice);
  void mirrorRowToSupabase("customer_quotations", db.prepare("SELECT * FROM customer_quotations WHERE id = ?").get(qt.id));
  if (existingShipment) {
    void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(existingShipment.id));
  }
  logAudit({ userId: req.user.id, action: "CREATE_INVOICE_FROM_QUOTE", entity: "CustomerInvoice", entityId: invoiceId, ipAddress: getClientIp(req), metadata: { quoteNumber: qt.quoteNumber, invoiceNumber } });
  res.status(201).json({ invoice: createdInvoice, shipmentId: existingShipment?.id || null });
});
var createRfqSchema = z5.object({
  title: z5.string().trim().min(3).max(180),
  shipmentId: z5.string().optional().nullable(),
  shipmentLegId: z5.string().optional().nullable(),
  customerId: z5.string().optional().nullable(),
  originLocation: z5.string().trim().min(2).max(160),
  originCountry: z5.string().trim().min(2).max(80).default("Kenya"),
  destLocation: z5.string().trim().min(2).max(160),
  destCountry: z5.string().trim().min(2).max(80).default("Uganda"),
  transportMode: z5.enum(["ROAD", "SEA", "AIR", "MULTIMODAL"]).default("ROAD"),
  vehicleType: z5.enum(VEHICLE_TYPES).default("TRAILER"),
  weightKg: z5.coerce.number().positive().optional().nullable(),
  volumeCbm: z5.coerce.number().positive().optional().nullable(),
  cargoSummary: z5.string().trim().max(500).optional().nullable(),
  pickupDate: z5.string().min(4),
  deliveryDeadline: z5.string().optional().nullable(),
  targetBudget: z5.coerce.number().positive().optional().nullable(),
  currency: z5.enum(CURRENCIES).default("UGX"),
  invitedTransporterIds: z5.array(z5.string()).min(1, "Select at least one verified transporter to invite.")
});
router5.get("/rfqs", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "TRANSPORTER_ADMIN"), (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push("EXISTS (SELECT 1 FROM rfq_invitations ri WHERE ri.rfqId = r.id AND ri.transporterId = ?)");
    params.push(req.user.transporterId || "");
  }
  const rfqs = db.prepare(
    `SELECT r.*, s.trackingNumber, s.shipmentNumber, c.companyName as customerName,
              u.name as approvedByName
       FROM rfqs r
       LEFT JOIN shipments s ON s.id = r.shipmentId
       LEFT JOIN customers c ON c.id = r.customerId
       LEFT JOIN users u ON u.id = r.approvedById
       WHERE ${conditions.join(" AND ")}
       ORDER BY r.createdAt DESC`
  ).all(...params);
  const enriched = rfqs.map((rfq) => {
    const invitations = req.user.role === "TRANSPORTER_ADMIN" ? [] : db.prepare(
      `SELECT ri.*, t.businessName, t.verificationStatus, t.rating, t.completedJobsCount, t.onTimeJobsCount
               FROM rfq_invitations ri
               JOIN transporters t ON t.id = ri.transporterId
               WHERE ri.rfqId = ?`
    ).all(rfq.id);
    const bidFilter = req.user.role === "TRANSPORTER_ADMIN" ? "AND b.transporterId = ?" : "";
    const bidParams = req.user.role === "TRANSPORTER_ADMIN" ? [rfq.id, req.user.transporterId] : [rfq.id];
    const bids = db.prepare(
      `SELECT b.*, t.businessName as transporterName, t.verificationStatus, t.rating,
                t.completedJobsCount, t.onTimeJobsCount, t.availableRoutes,
                (SELECT COUNT(*) FROM transporter_documents td WHERE td.transporterId = t.id) as docsCount
         FROM transporter_bids b
         JOIN transporters t ON t.id = b.transporterId
         WHERE b.rfqId = ? ${bidFilter}
         ORDER BY b.convertedAmountUgx ASC`
    ).all(...bidParams);
    return { ...rfq, invitations, bids };
  });
  res.json({ data: enriched });
});
router5.post("/rfqs", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = createRfqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid RFQ payload", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const uniqueTransporterIds = [...new Set(d.invitedTransporterIds)];
  if (d.shipmentId && !db.prepare("SELECT id FROM shipments WHERE id = ?").get(d.shipmentId)) {
    res.status(422).json({ message: "Referenced shipment does not exist." });
    return;
  }
  if (d.shipmentLegId && !db.prepare("SELECT id FROM shipment_legs WHERE id = ?").get(d.shipmentLegId)) {
    res.status(422).json({ message: "Referenced transport leg does not exist." });
    return;
  }
  if (d.customerId && !db.prepare("SELECT id FROM customers WHERE id = ?").get(d.customerId)) {
    res.status(422).json({ message: "Referenced customer does not exist." });
    return;
  }
  const placeholders = uniqueTransporterIds.map(() => "?").join(",");
  const invited = db.prepare(`SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id IN (${placeholders})`).all(...uniqueTransporterIds);
  if (invited.length !== uniqueTransporterIds.length) {
    res.status(404).json({ message: "One or more selected transporters do not exist." });
    return;
  }
  const unverified = invited.filter((t) => !t.isActive || t.verificationStatus !== "VERIFIED");
  if (unverified.length > 0) {
    res.status(403).json({
      message: `Transporter Verification Gate: Cannot invite inactive or unverified transporter(s): ${unverified.map((u) => u.businessName).join(", ")}. Verify their compliance documents first.`
    });
    return;
  }
  const rfqId = newId();
  const rfqNumber = generateCode("BCL-RFQ");
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO rfqs (
        id, rfqNumber, title, shipmentId, shipmentLegId, customerId, originLocation, originCountry,
        destLocation, destCountry, transportMode, vehicleType, weightKg, volumeCbm, cargoSummary,
        pickupDate, deliveryDeadline, targetBudget, currency, status, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
    `).run(
      rfqId,
      rfqNumber,
      d.title,
      d.shipmentId || null,
      d.shipmentLegId || null,
      d.customerId || null,
      d.originLocation,
      d.originCountry,
      d.destLocation,
      d.destCountry,
      d.transportMode,
      d.vehicleType,
      d.weightKg ?? null,
      d.volumeCbm ?? null,
      d.cargoSummary || null,
      d.pickupDate,
      d.deliveryDeadline || null,
      d.targetBudget ?? null,
      d.currency,
      req.user.id
    );
    const invStmt = db.prepare(`INSERT INTO rfq_invitations (id, rfqId, transporterId, status) VALUES (?, ?, ?, 'INVITED')`);
    for (const tid of uniqueTransporterIds) {
      invStmt.run(newId(), rfqId, tid);
    }
  });
  tx();
  for (const tid of uniqueTransporterIds) {
    dispatchNotification({
      eventType: "TRANSPORTER_RFQ_INVITE",
      title: `Transport RFQ Invitation: ${rfqNumber}`,
      message: `${d.title} (${d.originLocation} \u2192 ${d.destLocation}) \u2014 submit your quotation.`,
      entityType: "RFQ",
      entityId: rfqId,
      transporterId: tid,
      requestedExternalChannels: ["EMAIL", "WHATSAPP"]
    });
  }
  const createdRfq = db.prepare("SELECT * FROM rfqs WHERE id = ?").get(rfqId);
  const createdInvitations = db.prepare("SELECT * FROM rfq_invitations WHERE rfqId = ?").all(rfqId);
  void mirrorRowToSupabase("rfqs", createdRfq);
  if (createdInvitations.length > 0) void mirrorRowsToSupabase("rfq_invitations", createdInvitations);
  logAudit({ userId: req.user.id, action: "CREATE_RFQ", entity: "RFQ", entityId: rfqId, ipAddress: getClientIp(req), metadata: { rfqNumber, invitedCount: d.invitedTransporterIds.length } });
  res.status(201).json(createdRfq);
});
router5.post("/rfqs/:id/bids", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const rfq = db.prepare("SELECT * FROM rfqs WHERE id = ?").get(req.params.id);
  if (!rfq) {
    res.status(404).json({ message: "RFQ not found" });
    return;
  }
  if (!["OPEN", "QUOTED"].includes(rfq.status)) {
    res.status(400).json({ message: `This RFQ is ${rfq.status} and no longer accepting quotations.` });
    return;
  }
  const transporterId = req.user.role === "TRANSPORTER_ADMIN" ? req.user.transporterId : req.body.transporterId;
  if (!transporterId) {
    res.status(422).json({ message: "Transporter is required." });
    return;
  }
  const trn = db.prepare("SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?").get(transporterId);
  if (!trn || !trn.isActive || trn.verificationStatus !== "VERIFIED") {
    res.status(403).json({ message: "Only active VERIFIED transporters may submit quotations." });
    return;
  }
  if (req.user.role === "TRANSPORTER_ADMIN") {
    const invited = db.prepare("SELECT id FROM rfq_invitations WHERE rfqId = ? AND transporterId = ?").get(rfq.id, transporterId);
    if (!invited) {
      res.status(403).json({ message: "Your company was not invited to quote on this RFQ." });
      return;
    }
  }
  const parsed = z5.object({
    quotedAmount: z5.coerce.number().positive(),
    currency: z5.enum(CURRENCIES).default("UGX"),
    exchangeRate: z5.coerce.number().positive().default(1),
    estimatedTransitDays: z5.coerce.number().int().positive().optional().nullable(),
    proposedVehicleType: z5.string().trim().max(80).optional().nullable(),
    validUntil: z5.string().optional().nullable(),
    notes: z5.string().trim().max(500).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid transporter bid details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const fx = computeUgxAmount(d.quotedAmount, d.currency, d.exchangeRate);
  const bidId = newId();
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transporter_bids (
        id, rfqId, transporterId, submittedById, quotedAmount, currency, exchangeRate,
        convertedAmountUgx, conversionDate, estimatedTransitDays, proposedVehicleType, validUntil, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')
    `).run(
      bidId,
      rfq.id,
      transporterId,
      req.user.id,
      d.quotedAmount,
      fx.currency,
      fx.exchangeRate,
      fx.convertedAmountUgx,
      fx.conversionDate,
      d.estimatedTransitDays ?? null,
      d.proposedVehicleType || null,
      d.validUntil || null,
      d.notes || null
    );
    db.prepare(`UPDATE rfqs SET status = 'QUOTED', updatedAt = datetime('now') WHERE id = ? AND status = 'OPEN'`).run(rfq.id);
    db.prepare(`UPDATE rfq_invitations SET status = 'QUOTED' WHERE rfqId = ? AND transporterId = ?`).run(rfq.id, transporterId);
  });
  tx();
  dispatchNotification({
    eventType: "QUOTATION_READY",
    title: `Transporter Bid Received: ${rfq.rfqNumber}`,
    message: `${trn.businessName} quoted ${fx.currency} ${d.quotedAmount.toLocaleString()}.`,
    entityType: "RFQ",
    entityId: rfq.id,
    recipientRoles: ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"]
  });
  const createdBid = db.prepare("SELECT * FROM transporter_bids WHERE id = ?").get(bidId);
  const updatedRfq = db.prepare("SELECT * FROM rfqs WHERE id = ?").get(rfq.id);
  const updatedInvitations = db.prepare("SELECT * FROM rfq_invitations WHERE rfqId = ? AND transporterId = ?").all(rfq.id, transporterId);
  void mirrorRowToSupabase("rfqs", updatedRfq);
  void mirrorRowToSupabase("transporter_bids", createdBid);
  if (updatedInvitations.length > 0) void mirrorRowsToSupabase("rfq_invitations", updatedInvitations);
  logAudit({ userId: req.user.id, action: "SUBMIT_TRANSPORTER_BID", entity: "TransporterBid", entityId: bidId, ipAddress: getClientIp(req), metadata: { rfqId: rfq.id, amount: d.quotedAmount } });
  res.status(201).json(createdBid);
});
router5.post("/rfqs/:id/recommend/:bidId", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const bid = db.prepare("SELECT id FROM transporter_bids WHERE id = ? AND rfqId = ?").get(req.params.bidId, req.params.id);
  if (!bid) {
    res.status(404).json({ message: "RFQ or transporter bid not found." });
    return;
  }
  const rationale = String(req.body?.approvalNotes || "").trim();
  db.prepare(`UPDATE rfqs SET recommendedBidId = ?, approvalNotes = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    req.params.bidId,
    rationale || null,
    req.params.id
  );
  dispatchNotification({
    eventType: "TRANSPORTER_ASSIGNMENT",
    title: "Transporter Bid Recommended for Management Approval",
    message: rationale || "Operations has recommended a winning transporter bid for your approval.",
    entityType: "RFQ",
    entityId: req.params.id,
    recipientRoles: ["SUPER_ADMIN", "MANAGEMENT"]
  });
  const recommendedRfq = db.prepare("SELECT * FROM rfqs WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("rfqs", recommendedRfq);
  res.json(recommendedRfq);
});
router5.post("/rfqs/:id/approve/:bidId", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), (req, res) => {
  const approvalRationale = String(req.body?.approvalRationale || "").trim();
  if (approvalRationale.length < 5) {
    res.status(422).json({
      message: "Please enter a brief management approval rationale (e.g., reliability score, insurance validity, route experience, and price balance)."
    });
    return;
  }
  const rfq = db.prepare("SELECT * FROM rfqs WHERE id = ?").get(req.params.id);
  const bid = db.prepare("SELECT * FROM transporter_bids WHERE id = ? AND rfqId = ?").get(req.params.bidId, req.params.id);
  if (!rfq || !bid) {
    res.status(404).json({ message: "RFQ or transporter bid not found." });
    return;
  }
  const trn = db.prepare("SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?").get(bid.transporterId);
  if (!trn || !trn.isActive || trn.verificationStatus !== "VERIFIED") {
    res.status(403).json({ message: "Transporter Verification Gate: Transporter is no longer active or VERIFIED." });
    return;
  }
  const assignmentId = newId();
  const assignmentNumber = generateCode("BCL-ASG");
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE rfqs
      SET status = 'AWARDED', awardedBidId = ?, approvalNotes = ?, approvedById = ?, approvedAt = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(bid.id, approvalRationale, req.user.id, nowIso, rfq.id);
    db.prepare(`UPDATE transporter_bids SET status = 'AWARDED', updatedAt = datetime('now') WHERE id = ?`).run(bid.id);
    db.prepare(`UPDATE transporter_bids SET status = 'REJECTED', updatedAt = datetime('now') WHERE rfqId = ? AND id != ?`).run(rfq.id, bid.id);
    let targetShipmentId = rfq.shipmentId ? String(rfq.shipmentId) : null;
    let targetLegId = rfq.shipmentLegId ? String(rfq.shipmentLegId) : null;
    if (!targetShipmentId && rfq.customerId) {
      targetShipmentId = newId();
      const trackingNo = generateTrackingNumber();
      db.prepare(`
        INSERT INTO shipments (id, shipmentNumber, trackingNumber, customerId, shipmentMode, cargoScope, cargoDescription, originCity, originCountry, destCity, destCountry, weightKg, status, createdById)
        VALUES (?, ?, ?, ?, ?, 'CROSS_BORDER', ?, ?, ?, ?, ?, ?, 'AWAITING_COLLECTION', ?)
      `).run(
        targetShipmentId,
        generateCode("SHP"),
        trackingNo,
        rfq.customerId,
        rfq.transportMode || "ROAD",
        rfq.title,
        rfq.originLocation,
        rfq.originCountry,
        rfq.destLocation,
        rfq.destCountry,
        rfq.weightKg ?? null,
        req.user.id
      );
      targetLegId = newId();
      db.prepare(`
        INSERT INTO shipment_legs (id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry, transporterId, agreedCost, currency, exchangeRate, convertedCostUgx, conversionDate, status)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED')
      `).run(
        targetLegId,
        targetShipmentId,
        rfq.transportMode === "MULTIMODAL" ? "ROAD" : rfq.transportMode,
        rfq.originLocation,
        rfq.originCountry,
        rfq.destLocation,
        rfq.destCountry,
        bid.transporterId,
        bid.quotedAmount,
        bid.currency,
        bid.exchangeRate,
        bid.convertedAmountUgx,
        bid.conversionDate
      );
    } else if (targetLegId) {
      db.prepare(`
        UPDATE shipment_legs
        SET transporterId = ?, agreedCost = ?, currency = ?, exchangeRate = ?, convertedCostUgx = ?, conversionDate = ?, status = 'ASSIGNED', updatedAt = datetime('now')
        WHERE id = ?
      `).run(bid.transporterId, bid.quotedAmount, bid.currency, bid.exchangeRate, bid.convertedAmountUgx, bid.conversionDate, targetLegId);
    }
    if (targetShipmentId) {
      db.prepare(`
        INSERT INTO transporter_assignments (
          id, assignmentNumber, shipmentId, shipmentLegId, rfqId, bidId, transporterId,
          agreedAmount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          awardMethod, approvalRationale, approvedById, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPETITIVE_RFQ', ?, ?, 'ASSIGNED')
      `).run(
        assignmentId,
        assignmentNumber,
        targetShipmentId,
        targetLegId,
        rfq.id,
        bid.id,
        bid.transporterId,
        bid.quotedAmount,
        bid.currency,
        bid.exchangeRate,
        bid.convertedAmountUgx,
        bid.conversionDate,
        approvalRationale,
        req.user.id
      );
      db.prepare(`UPDATE shipments SET status = 'AWAITING_COLLECTION', updatedAt = datetime('now') WHERE id = ? AND status = 'BOOKING_RECEIVED'`).run(
        targetShipmentId
      );
    }
    return { assignmentId, targetShipmentId };
  });
  const result = tx();
  dispatchNotification({
    eventType: "TRANSPORTER_ASSIGNMENT",
    title: `Transport Contract Awarded: ${assignmentNumber}`,
    message: `${trn.businessName} has been awarded ${rfq.rfqNumber}. Please register vehicle and driver for dispatch.`,
    entityType: "TransporterAssignment",
    entityId: result.assignmentId,
    transporterId: String(bid.transporterId),
    recipientRoles: ["OPERATIONS", "FINANCE"],
    requestedExternalChannels: ["EMAIL", "SMS"]
  });
  const awardedRfq = db.prepare("SELECT * FROM rfqs WHERE id = ?").get(rfq.id);
  const allBids = db.prepare("SELECT * FROM transporter_bids WHERE rfqId = ?").all(rfq.id);
  const createdAssignment = db.prepare("SELECT * FROM transporter_assignments WHERE id = ?").get(result.assignmentId);
  void mirrorRowToSupabase("rfqs", awardedRfq);
  if (allBids.length > 0) void mirrorRowsToSupabase("transporter_bids", allBids);
  if (result.targetShipmentId) {
    void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(result.targetShipmentId));
    const legs = db.prepare("SELECT * FROM shipment_legs WHERE shipmentId = ?").all(result.targetShipmentId);
    if (legs.length > 0) void mirrorRowsToSupabase("shipment_legs", legs);
  }
  if (createdAssignment) void mirrorRowToSupabase("transporter_assignments", createdAssignment);
  logAudit({
    userId: req.user.id,
    action: "APPROVE_AND_AWARD_RFQ",
    entity: "RFQ",
    entityId: String(rfq.id),
    ipAddress: getClientIp(req),
    metadata: { bidId: bid.id, transporterId: bid.transporterId, rationale: approvalRationale }
  });
  res.json({
    message: "Transporter approved and contract assignment created.",
    assignment: createdAssignment
  });
});
router5.get("/assignments", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "TRANSPORTER_ADMIN", "DRIVER"), (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push("ta.transporterId = ?");
    params.push(req.user.transporterId || "");
  } else if (req.user.role === "DRIVER") {
    conditions.push("ta.driverId = ?");
    params.push(req.user.driverId || "");
  }
  const hideMoney = req.user.role === "DRIVER";
  const rows = db.prepare(
    `SELECT ta.id, ta.assignmentNumber, ta.shipmentId, ta.shipmentLegId, ta.rfqId, ta.transporterId,
              ta.vehicleId, ta.driverId,
              ${hideMoney ? "NULL as agreedAmount, NULL as convertedAmountUgx," : "ta.agreedAmount, ta.convertedAmountUgx,"}
              ta.currency, ta.awardMethod, ta.approvalRationale, ta.status, ta.performanceRating, ta.performanceNotes, ta.assignedAt, ta.completedAt,
              s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.status as shipmentStatus,
              l.originLocation as legOrigin, l.destLocation as legDest, l.status as legStatus,
              t.businessName as transporterName, v.registrationNo as vehicleReg, d.name as driverName, d.phone as driverPhone
       FROM transporter_assignments ta
       JOIN shipments s ON s.id = ta.shipmentId
       JOIN transporters t ON t.id = ta.transporterId
       LEFT JOIN shipment_legs l ON l.id = ta.shipmentLegId
       LEFT JOIN vehicles v ON v.id = ta.vehicleId
       LEFT JOIN drivers d ON d.id = ta.driverId
       WHERE ${conditions.join(" AND ")}
       ORDER BY ta.assignedAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router5.post("/assignments/manual", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT"), (req, res) => {
  const parsed = z5.object({
    shipmentId: z5.string().min(1),
    shipmentLegId: z5.string().optional().nullable(),
    transporterId: z5.string().min(1),
    agreedAmount: z5.coerce.number().positive(),
    currency: z5.enum(CURRENCIES).default("UGX"),
    exchangeRate: z5.coerce.number().positive().default(1),
    approvalRationale: z5.string().trim().min(5).max(500)
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Valid shipment, transporter, agreed cost, and approval rationale are required." });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM shipments WHERE id = ?").get(d.shipmentId)) {
    res.status(404).json({ message: "Selected shipment not found." });
    return;
  }
  if (d.shipmentLegId && !db.prepare("SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(d.shipmentLegId, d.shipmentId)) {
    res.status(422).json({ message: "Selected transport leg does not belong to this shipment." });
    return;
  }
  const trn = db.prepare("SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?").get(d.transporterId);
  if (!trn || !trn.isActive || trn.verificationStatus !== "VERIFIED") {
    res.status(403).json({ message: "Transporter Verification Gate: Cannot assign cargo to an inactive or unverified transporter." });
    return;
  }
  const fx = computeUgxAmount(d.agreedAmount, d.currency, d.exchangeRate);
  const id = newId();
  const assignmentNumber = generateCode("BCL-ASG");
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transporter_assignments (
        id, assignmentNumber, shipmentId, shipmentLegId, transporterId, agreedAmount, currency,
        exchangeRate, convertedAmountUgx, conversionDate, awardMethod, approvalRationale, approvedById, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL_NEGOTIATION', ?, ?, 'ASSIGNED')
    `).run(
      id,
      assignmentNumber,
      d.shipmentId,
      d.shipmentLegId || null,
      d.transporterId,
      d.agreedAmount,
      fx.currency,
      fx.exchangeRate,
      fx.convertedAmountUgx,
      fx.conversionDate,
      d.approvalRationale,
      req.user.id
    );
    if (d.shipmentLegId) {
      db.prepare(`
        UPDATE shipment_legs
        SET transporterId = ?, agreedCost = ?, currency = ?, exchangeRate = ?, convertedCostUgx = ?, conversionDate = ?, status = 'ASSIGNED', updatedAt = datetime('now')
        WHERE id = ?
      `).run(d.transporterId, d.agreedAmount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate, d.shipmentLegId);
    }
  });
  tx();
  dispatchNotification({
    eventType: "TRANSPORTER_ASSIGNMENT",
    title: `Manual Assignment Issued: ${assignmentNumber}`,
    message: `Assigned to ${trn.businessName}. Register vehicle and driver to dispatch.`,
    entityType: "TransporterAssignment",
    entityId: id,
    transporterId: d.transporterId
  });
  const createdAssignment = db.prepare("SELECT * FROM transporter_assignments WHERE id = ?").get(id);
  void mirrorRowToSupabase("transporter_assignments", createdAssignment);
  if (d.shipmentLegId) {
    void mirrorRowToSupabase("shipment_legs", db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(d.shipmentLegId));
  }
  logAudit({ userId: req.user.id, action: "MANUAL_TRANSPORTER_ASSIGNMENT", entity: "TransporterAssignment", entityId: id, ipAddress: getClientIp(req), metadata: { rationale: d.approvalRationale } });
  res.status(201).json(createdAssignment);
});
router5.patch("/assignments/:id/dispatch", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN"), (req, res) => {
  const assignment = db.prepare("SELECT * FROM transporter_assignments WHERE id = ?").get(req.params.id);
  if (!assignment) {
    res.status(404).json({ message: "Assignment not found" });
    return;
  }
  if (req.user.role === "TRANSPORTER_ADMIN" && req.user.transporterId !== assignment.transporterId) {
    res.status(403).json({ message: "You may only dispatch vehicles and drivers for your own assignments." });
    return;
  }
  const parsed = z5.object({
    vehicleId: z5.string().min(1),
    driverId: z5.string().min(1)
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Both vehicle and driver are required." });
    return;
  }
  const veh = db.prepare("SELECT id, transporterId, registrationNo, isActive, status FROM vehicles WHERE id = ?").get(parsed.data.vehicleId);
  const drv = db.prepare("SELECT id, transporterId, name, isActive, status FROM drivers WHERE id = ?").get(parsed.data.driverId);
  if (!veh || veh.transporterId !== assignment.transporterId) {
    res.status(400).json({ message: "Selected vehicle does not belong to the assigned transporter." });
    return;
  }
  if (!veh.isActive || veh.status === "OUT_OF_SERVICE") {
    res.status(422).json({ message: "Selected vehicle is out of service or inactive." });
    return;
  }
  if (!drv || drv.transporterId !== assignment.transporterId) {
    res.status(400).json({ message: "Selected driver is not employed by the assigned transporter." });
    return;
  }
  if (!drv.isActive || drv.status === "INACTIVE") {
    res.status(422).json({ message: "Selected driver is inactive and cannot be dispatched." });
    return;
  }
  const tx = db.transaction(() => {
    db.prepare(`UPDATE transporter_assignments SET vehicleId = ?, driverId = ?, status = 'IN_PROGRESS', updatedAt = datetime('now') WHERE id = ?`).run(
      veh.id,
      drv.id,
      assignment.id
    );
    if (assignment.shipmentLegId) {
      db.prepare(`UPDATE shipment_legs SET vehicleId = ?, driverId = ?, status = 'ASSIGNED', updatedAt = datetime('now') WHERE id = ?`).run(
        veh.id,
        drv.id,
        assignment.shipmentLegId
      );
    }
  });
  tx();
  dispatchNotification({
    eventType: "TRANSPORTER_ASSIGNMENT",
    title: `Trip Assigned: ${assignment.assignmentNumber}`,
    message: `You have been assigned vehicle ${veh.registrationNo}. Open the Driver Portal for collection instructions.`,
    entityType: "Shipment",
    entityId: assignment.shipmentId,
    driverId: drv.id,
    recipientRoles: ["OPERATIONS"]
  });
  const updatedAssignment = db.prepare("SELECT * FROM transporter_assignments WHERE id = ?").get(assignment.id);
  void mirrorRowToSupabase("transporter_assignments", updatedAssignment);
  if (assignment.shipmentLegId) {
    void mirrorRowToSupabase("shipment_legs", db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(assignment.shipmentLegId));
  }
  logAudit({ userId: req.user.id, action: "ASSIGN_VEHICLE_DRIVER", entity: "TransporterAssignment", entityId: assignment.id, ipAddress: getClientIp(req), metadata: { vehicleReg: veh.registrationNo, driverName: drv.name } });
  res.json(updatedAssignment);
});
router5.patch("/assignments/:id/rate", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = z5.object({
    performanceRating: z5.coerce.number().int().min(1).max(5),
    performanceNotes: z5.string().trim().max(400).optional().nullable(),
    wasOnTime: z5.boolean().default(true)
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Provide a rating between 1 and 5." });
    return;
  }
  const asg = db.prepare("SELECT id, transporterId, performanceRating FROM transporter_assignments WHERE id = ?").get(req.params.id);
  if (!asg) {
    res.status(404).json({ message: "Assignment not found" });
    return;
  }
  const isFirstRating = asg.performanceRating === null;
  const tx = db.transaction(() => {
    db.prepare(`UPDATE transporter_assignments SET performanceRating = ?, performanceNotes = ?, updatedAt = datetime('now') WHERE id = ?`).run(
      parsed.data.performanceRating,
      parsed.data.performanceNotes || null,
      asg.id
    );
    const stats = db.prepare("SELECT AVG(performanceRating) as avgR, COUNT(*) as cnt FROM transporter_assignments WHERE transporterId = ? AND performanceRating IS NOT NULL").get(asg.transporterId);
    db.prepare(`
      UPDATE transporters
      SET rating = ?, completedJobsCount = MAX(completedJobsCount, ?), onTimeJobsCount = onTimeJobsCount + ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(Number((stats.avgR || 0).toFixed(2)), stats.cnt, isFirstRating && parsed.data.wasOnTime ? 1 : 0, asg.transporterId);
  });
  tx();
  const ratedAssignment = db.prepare("SELECT * FROM transporter_assignments WHERE id = ?").get(asg.id);
  void mirrorRowToSupabase("transporter_assignments", ratedAssignment);
  void mirrorRowToSupabase("transporters", db.prepare("SELECT * FROM transporters WHERE id = ?").get(asg.transporterId));
  res.json(ratedAssignment);
});
var procurement_default = router5;

// server/routes/settings.ts
import { Router as Router6 } from "express";
import fs6 from "fs";
import multer2 from "multer";
import path3 from "path";
import { z as z6 } from "zod";
var router6 = Router6();
var logoStorage = multer2.diskStorage({
  destination: LOGOS_UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path3.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "") || ".png";
    cb(null, `logo-${newId()}${ext}`);
  }
});
var uploadLogo = multer2({ storage: logoStorage, limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
var updateSettingsSchema = z6.object({
  companyName: z6.string().trim().min(2).max(160).optional(),
  address: z6.string().trim().max(300).optional().nullable(),
  phone: z6.string().trim().max(40).optional().nullable(),
  secondaryPhone: z6.string().trim().max(40).optional().nullable(),
  email: z6.string().trim().max(120).optional().nullable(),
  website: z6.string().trim().max(200).optional().nullable(),
  registrationNo: z6.string().trim().max(100).optional().nullable(),
  tin: z6.string().trim().max(60).optional().nullable(),
  defaultCurrency: z6.enum(["UGX", "USD", "EUR", "KES", "TZS", "RWF", "CNY", "AED"]).optional(),
  timezone: z6.string().trim().max(60).optional(),
  dateFormat: z6.enum(["DD/MM/YYYY", "YYYY-MM-DD"]).optional(),
  defaultVatRate: z6.coerce.number().min(0).max(50).optional(),
  invoicePrefix: z6.string().trim().min(2).max(20).optional(),
  nextInvoiceSeq: z6.coerce.number().int().min(1).optional(),
  trackingPrefix: z6.string().trim().min(2).max(10).optional(),
  paymentInstructions: z6.string().trim().max(1e3).optional().nullable(),
  invoiceTerms: z6.string().trim().max(1e3).optional().nullable(),
  businessDocsNotes: z6.string().trim().max(1e3).optional().nullable()
});
router6.get("/settings", authenticate, (_req, res) => {
  const row = db.prepare("SELECT * FROM company_settings WHERE id = ?").get("default");
  res.json({ ...row, providers: config.providers });
});
router6.put("/settings", authenticate, authorize("SUPER_ADMIN"), (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid company settings payload", errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== void 0);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    db.prepare(`UPDATE company_settings SET ${sets}, updatedAt = datetime('now') WHERE id = 'default'`).run(
      ...entries.map(([, v]) => v === "" ? null : v)
    );
  }
  void mirrorRowToSupabase("company_settings", db.prepare("SELECT * FROM company_settings WHERE id = ?").get("default"));
  logAudit({ userId: req.user?.id, action: "SETTINGS_UPDATED", entity: "CompanySettings", entityId: "default", ipAddress: getClientIp(req), metadata: { fields: entries.map(([k]) => k) } });
  res.json(db.prepare("SELECT * FROM company_settings WHERE id = ?").get("default"));
});
router6.post(
  "/settings/logo",
  authenticate,
  authorize("SUPER_ADMIN"),
  uploadLimiter,
  uploadLogo.single("logo"),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ message: "Please select an image file (JPEG, PNG, or WebP)." });
      return;
    }
    const check = verifyFileMagicBytes(req.file.path);
    if (!check.valid || check.detectedMime === "application/pdf") {
      fs6.unlink(req.file.path, () => {
      });
      res.status(415).json({ message: "Only valid JPEG, PNG, or WebP images are permitted." });
      return;
    }
    const storagePath = `logos/${req.file.filename}`;
    const uploaded = await uploadToSupabaseBucket({
      bucket: SUPABASE_BUCKETS.companyLogos,
      storagePath,
      localFilePath: req.file.path,
      contentType: check.detectedMime || req.file.mimetype
    });
    const logoUrl = uploaded.uploaded && uploaded.publicUrl ? uploaded.publicUrl : `/api/settings/logo/${req.file.filename}`;
    db.prepare(`UPDATE company_settings SET logoUrl = ?, updatedAt = datetime('now') WHERE id = 'default'`).run(logoUrl);
    void mirrorRowToSupabase("company_settings", db.prepare("SELECT * FROM company_settings WHERE id = ?").get("default"));
    logAudit({ userId: req.user?.id, action: "COMPANY_LOGO_UPDATED", entity: "CompanySettings", entityId: "default", ipAddress: getClientIp(req) });
    res.json({ logoUrl });
  }
);
router6.get("/settings/logo/:filename", async (req, res) => {
  const safeName = path3.basename(req.params.filename);
  const fullPath = path3.resolve(LOGOS_UPLOAD_DIR, safeName);
  const rel = path3.relative(LOGOS_UPLOAD_DIR, fullPath);
  if (rel.startsWith("..") || path3.isAbsolute(rel)) {
    res.status(404).json({ message: "Logo not found" });
    return;
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (fs6.existsSync(fullPath)) {
    res.sendFile(fullPath);
    return;
  }
  const cloudBuf = await downloadFromSupabaseBucket(SUPABASE_BUCKETS.companyLogos, `logos/${safeName}`);
  if (cloudBuf) {
    const ext = path3.extname(safeName).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(cloudBuf);
    return;
  }
  res.status(404).json({ message: "Logo not found" });
});
router6.get("/notifications", authenticate, (req, res) => {
  const rows = db.prepare("SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 50").all(req.user.id);
  const unread = db.prepare("SELECT COUNT(*) as c FROM notifications WHERE userId = ? AND isRead = 0").get(req.user.id).c;
  res.json({ data: rows, unreadCount: unread, providers: config.providers });
});
router6.patch("/notifications/:id/read", authenticate, (req, res) => {
  db.prepare("UPDATE notifications SET isRead = 1 WHERE id = ? AND userId = ?").run(req.params.id, req.user.id);
  res.json({ message: "Marked as read" });
});
router6.post("/notifications/read-all", authenticate, (req, res) => {
  db.prepare("UPDATE notifications SET isRead = 1 WHERE userId = ?").run(req.user.id);
  res.json({ message: "All notifications marked as read" });
});
var createTicketSchema = z6.object({
  customerId: z6.string().optional(),
  shipmentId: z6.string().optional().nullable(),
  subject: z6.string().trim().min(3).max(160),
  category: z6.enum(["GENERAL", "TRACKING", "CUSTOMS", "BILLING", "COMPLAINT", "QUOTATION"]).default("GENERAL"),
  message: z6.string().trim().min(5).max(2e3)
});
router6.get("/support", authenticate, (req, res) => {
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "CUSTOMER") {
    if (!req.user.customerId) {
      res.json({ data: [] });
      return;
    }
    conditions.push("t.customerId = ?");
    params.push(req.user.customerId);
  } else if (!["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"].includes(req.user.role)) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  const rows = db.prepare(
    `SELECT t.*, c.companyName as customerName, s.trackingNumber, u.name as createdByName
       FROM support_tickets t
       JOIN customers c ON c.id = t.customerId
       LEFT JOIN shipments s ON s.id = t.shipmentId
       LEFT JOIN users u ON u.id = t.createdById
       WHERE ${conditions.join(" AND ")}
       ORDER BY t.createdAt DESC`
  ).all(...params);
  res.json({ data: rows });
});
router6.post("/support", authenticate, authorize("CUSTOMER", "SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid support request", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const customerId = req.user.role === "CUSTOMER" ? req.user.customerId : d.customerId;
  if (!customerId) {
    res.status(400).json({ message: "Customer reference is required." });
    return;
  }
  if (!db.prepare("SELECT id FROM customers WHERE id = ?").get(customerId)) {
    res.status(404).json({ message: "Customer profile not found." });
    return;
  }
  if (d.shipmentId) {
    const shp = db.prepare("SELECT id, customerId FROM shipments WHERE id = ?").get(d.shipmentId);
    if (!shp || shp.customerId !== customerId) {
      res.status(422).json({ message: "Selected shipment does not belong to this customer." });
      return;
    }
  }
  const id = newId();
  const ticketNumber = generateCode("BCL-SUP");
  db.prepare(`
    INSERT INTO support_tickets (id, ticketNumber, customerId, shipmentId, subject, category, message, status, createdById)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(id, ticketNumber, customerId, d.shipmentId || null, d.subject, d.category, d.message, req.user.id);
  dispatchNotification({
    eventType: "SUPPORT_TICKET",
    title: `Support Inquiry ${ticketNumber}`,
    message: d.subject,
    entityType: "SupportTicket",
    entityId: id,
    recipientRoles: ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"]
  });
  const createdTicket = db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(id);
  void mirrorRowToSupabase("support_tickets", createdTicket);
  logAudit({ userId: req.user.id, action: "CREATE_SUPPORT_TICKET", entity: "SupportTicket", entityId: id, ipAddress: getClientIp(req) });
  res.status(201).json(createdTicket);
});
router6.patch("/support/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = z6.object({
    status: z6.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
    resolutionNotes: z6.string().trim().max(2e3).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid ticket update" });
    return;
  }
  const ticket = db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(req.params.id);
  if (!ticket) {
    res.status(404).json({ message: "Support ticket not found" });
    return;
  }
  db.prepare(`UPDATE support_tickets SET status = ?, resolutionNotes = ?, assignedToId = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    parsed.data.status,
    parsed.data.resolutionNotes || null,
    req.user.id,
    req.params.id
  );
  dispatchNotification({
    eventType: "SUPPORT_TICKET",
    title: `Support Ticket ${ticket.ticketNumber} Updated`,
    message: `Status changed to ${parsed.data.status}.`,
    entityType: "SupportTicket",
    entityId: ticket.id,
    customerId: ticket.customerId
  });
  const updatedTicket = db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("support_tickets", updatedTicket);
  res.json(updatedTicket);
});
var settings_default = router6;

// server/routes/shipments.ts
import { Router as Router7 } from "express";
import fs7 from "fs";
import multer3 from "multer";
import path4 from "path";
import { z as z7 } from "zod";
var ioRef2 = null;
function bindShipmentsSocket(io) {
  ioRef2 = io;
}
var router7 = Router7();
var docStorage = multer3.diskStorage({
  destination: DOCS_UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path4.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "") || ".bin";
    cb(null, `doc-${newId()}${ext}`);
  }
});
var uploadDoc = multer3({ storage: docStorage, limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
router7.get("/public/track/:trackingNumber", publicTrackLimiter, (req, res) => {
  const code = String(req.params.trackingNumber || "").trim().toUpperCase();
  if (code.length < 5 || code.length > 40) {
    res.status(400).json({ message: "Please enter a valid tracking number." });
    return;
  }
  const shipment = db.prepare(
    `SELECT s.id, s.shipmentNumber, s.trackingNumber, s.shipmentMode, s.cargoScope, s.cargoDescription,
              s.originCity, s.originCountry, s.originPortAirport, s.transitCountries, s.borderPost,
              s.destCity, s.destCountry, s.destPortAirport, s.customsClearanceLocation,
              s.status, s.bookingDate, s.deliveryDeadline, s.actualDelivery,
              s.weightKg, s.weightUnit, s.volumeCbm, s.packageCount, s.updatedAt,
              g.name as cargoCategory
       FROM shipments s
       LEFT JOIN goods_types g ON g.id = s.goodsTypeId
       WHERE UPPER(s.trackingNumber) = ?`
  ).get(code);
  if (!shipment) {
    res.status(404).json({ message: "No shipment found for that tracking number. Please check and try again." });
    return;
  }
  const legs = db.prepare(
    `SELECT legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
              plannedDeparture, actualDeparture, estimatedArrival, actualArrival, status
       FROM shipment_legs WHERE shipmentId = ? ORDER BY legSequence ASC`
  ).all(shipment.id);
  const customs = db.prepare(
    `SELECT clearanceLocation, borderPostOrPort, status, submittedAt, clearedAt
       FROM customs_cases WHERE shipmentId = ? ORDER BY createdAt DESC`
  ).all(shipment.id);
  const timeline = db.prepare(
    `SELECT id, previousStatus, status, location, city, country, latitude, longitude, isIncident, notes, recordedAt
       FROM tracking_events
       WHERE shipmentId = ? AND isPublic = 1
       ORDER BY recordedAt DESC`
  ).all(shipment.id);
  const deliveryConfirmation = db.prepare(
    `SELECT deliveredAt, deliveryLocation, conditionNotes
       FROM delivery_confirmations
       WHERE shipmentId = ?
       ORDER BY deliveredAt DESC
       LIMIT 1`
  ).get(shipment.id) || null;
  const branding = db.prepare("SELECT companyName, logoUrl, phone, email, website, timezone FROM company_settings WHERE id = ?").get("default");
  const currentLocation = db.prepare(`
    SELECT
      COALESCE((SELECT gl.latitude FROM gps_locations gl WHERE gl.shipmentId = ? AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
               (SELECT te.latitude FROM tracking_events te WHERE te.shipmentId = ? AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lat,
      COALESCE((SELECT gl.longitude FROM gps_locations gl WHERE gl.shipmentId = ? AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
               (SELECT te.longitude FROM tracking_events te WHERE te.shipmentId = ? AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lng,
      CASE WHEN EXISTS (SELECT 1 FROM gps_locations gl WHERE gl.shipmentId = ? AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))) THEN 'GPS'
           WHEN EXISTS (SELECT 1 FROM tracking_events te WHERE te.shipmentId = ? AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL) THEN 'MILESTONE'
           ELSE 'ROUTE' END as locationSource,
      COALESCE((SELECT gl.recordedAt FROM gps_locations gl WHERE gl.shipmentId = ? AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
               (SELECT te.recordedAt FROM tracking_events te WHERE te.shipmentId = ? AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as locationUpdatedAt,
      COALESCE((SELECT te.location FROM tracking_events te WHERE te.shipmentId = ? AND te.isPublic = 1 ORDER BY te.recordedAt DESC LIMIT 1), ?) as lastLocation
  `).get(shipment.id, shipment.id, shipment.id, shipment.id, shipment.id, shipment.id, shipment.id, shipment.id, shipment.id, shipment.destCity) || null;
  const { id: _hiddenId, ...publicShipment } = shipment;
  res.json({ branding, shipment: publicShipment, legs, customs, timeline, deliveryConfirmation, currentLocation });
});
router7.get("/shipments/role-map", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CLEARING_AGENT", "TRANSPORTER_ADMIN", "DRIVER", "CUSTOMER"), (req, res) => {
  const filters = ["s.status NOT IN ('DELIVERED','CANCELLED')"];
  const params = [];
  const role = req.user.role;
  if (role === "CUSTOMER") {
    filters.push("s.customerId = ?");
    params.push(req.user.customerId || "");
  } else if (role === "TRANSPORTER_ADMIN") {
    filters.push("(s.transporterId = ? OR EXISTS (SELECT 1 FROM shipment_legs l WHERE l.shipmentId = s.id AND l.transporterId = ?))");
    params.push(req.user.transporterId || "", req.user.transporterId || "");
  } else if (role === "DRIVER") {
    filters.push("EXISTS (SELECT 1 FROM shipment_legs l WHERE l.shipmentId = s.id AND l.driverId = ?)");
    params.push(req.user.driverId || "");
  } else if (role === "CLEARING_AGENT") {
    filters.push("EXISTS (SELECT 1 FROM customs_cases cc WHERE cc.shipmentId = s.id AND cc.clearingAgentId = ?)");
    params.push(req.user.clearingAgentId || "");
  }
  const rows = db.prepare(`
    SELECT s.id, s.trackingNumber, s.originCity, s.destCity, s.shipmentMode, s.status, s.vehicleReg,
      COALESCE((SELECT gl.latitude FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
               (SELECT te.latitude FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lat,
      COALESCE((SELECT gl.longitude FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
               (SELECT te.longitude FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lng,
      CASE WHEN EXISTS (SELECT 1 FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))) THEN 'GPS'
           WHEN EXISTS (SELECT 1 FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL) THEN 'MILESTONE'
           ELSE 'ROUTE' END as locationSource,
      COALESCE((SELECT gl.recordedAt FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
               (SELECT te.recordedAt FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as locationUpdatedAt,
      COALESCE((SELECT te.location FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 ORDER BY te.recordedAt DESC LIMIT 1), s.destCity) as lastLocation
    FROM shipments s WHERE ${filters.join(" AND ")} ORDER BY s.updatedAt DESC
  `).all(...params);
  res.json({ data: rows });
});
router7.get("/driver/my-trips", authenticate, authorize("DRIVER", "SUPER_ADMIN", "OPERATIONS"), (req, res) => {
  const driverId = req.user.role === "DRIVER" ? req.user.driverId : String(req.query.driverId || "");
  if (!driverId) {
    res.json({ data: [] });
    return;
  }
  const rows = db.prepare(
    `SELECT l.id as legId, l.shipmentId, l.legSequence, l.transportMode, l.originLocation, l.originCountry,
              l.destLocation, l.destCountry, l.plannedDeparture, l.actualDeparture, l.estimatedArrival,
              l.actualArrival, l.status as legStatus, l.gpsSharingConsent, l.instructions, l.requiredDocuments,
              s.trackingNumber, s.shipmentNumber, s.shipmentMode, s.originCity, s.destCity,
              s.cargoDescription, s.weightKg, s.weightUnit, s.packageCount,
              s.deliveryAddress, s.consigneeName, s.consigneePhone, s.borderPost, s.status as shipmentStatus,
              v.registrationNo as vehicleReg, v.type as vehicleType,
              t.businessName as transporterName,
              (SELECT gl.latitude FROM gps_locations gl WHERE gl.shipmentLegId = l.id AND gl.consentVerified = 1 AND l.gpsSharingConsent = 1 ORDER BY gl.recordedAt DESC LIMIT 1) as latestLat,
              (SELECT gl.longitude FROM gps_locations gl WHERE gl.shipmentLegId = l.id AND gl.consentVerified = 1 AND l.gpsSharingConsent = 1 ORDER BY gl.recordedAt DESC LIMIT 1) as latestLng,
              (SELECT gl.recordedAt FROM gps_locations gl WHERE gl.shipmentLegId = l.id AND gl.consentVerified = 1 AND l.gpsSharingConsent = 1 ORDER BY gl.recordedAt DESC LIMIT 1) as latestGpsAt,
              (SELECT COUNT(*) FROM delivery_confirmations dc WHERE dc.shipmentLegId = l.id) as hasDeliveryConfirmation
       FROM shipment_legs l
       JOIN shipments s ON s.id = l.shipmentId
       LEFT JOIN vehicles v ON v.id = l.vehicleId
       LEFT JOIN transporters t ON t.id = l.transporterId
       WHERE l.driverId = ?
       ORDER BY CASE l.status WHEN 'IN_TRANSIT' THEN 0 WHEN 'COLLECTED' THEN 1 WHEN 'ASSIGNED' THEN 2 WHEN 'DELAYED' THEN 3 ELSE 4 END, l.plannedDeparture ASC`
  ).all(driverId);
  res.json({ data: rows });
});
router7.get("/shipments", authenticate, (req, res) => {
  const { status, mode, scope, paymentStatus, search } = req.query;
  const conditions = ["1 = 1"];
  const params = [];
  if (req.user.role === "CUSTOMER") {
    conditions.push("s.customerId = ?");
    params.push(req.user.customerId || "");
  } else if (req.user.role === "TRANSPORTER_ADMIN") {
    conditions.push(
      "(s.transporterId = ? OR EXISTS (SELECT 1 FROM shipment_legs l WHERE l.shipmentId = s.id AND l.transporterId = ?) OR EXISTS (SELECT 1 FROM transporter_assignments ta WHERE ta.shipmentId = s.id AND ta.transporterId = ?))"
    );
    params.push(req.user.transporterId || "", req.user.transporterId || "", req.user.transporterId || "");
  } else if (req.user.role === "DRIVER") {
    conditions.push("(s.driverId = ? OR EXISTS (SELECT 1 FROM shipment_legs l WHERE l.shipmentId = s.id AND l.driverId = ?))");
    params.push(req.user.driverId || "", req.user.driverId || "");
  } else if (req.user.role === "CLEARING_AGENT") {
    conditions.push("EXISTS (SELECT 1 FROM customs_cases cc WHERE cc.shipmentId = s.id AND cc.clearingAgentId = ?)");
    params.push(req.user.clearingAgentId || "");
  }
  if (status) {
    conditions.push("s.status = ?");
    params.push(status);
  }
  if (mode) {
    conditions.push("s.shipmentMode = ?");
    params.push(mode);
  }
  if (scope) {
    conditions.push("s.cargoScope = ?");
    params.push(scope);
  }
  if (search) {
    conditions.push("(s.trackingNumber LIKE ? OR s.shipmentNumber LIKE ? OR s.originCity LIKE ? OR s.destCity LIKE ? OR c.companyName LIKE ? OR COALESCE(c.customerCode, '') LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const hideFinancials = ["DRIVER", "CLEARING_AGENT", "TRANSPORTER_ADMIN"].includes(req.user.role);
  const rawRows = db.prepare(
    `SELECT s.id, s.shipmentNumber, s.trackingNumber, s.customerId, c.companyName as customerName, c.customerCode,
              s.goodsTypeId, g.name as goodsTypeName,
              s.shipmentMode, s.cargoScope, s.cargoDescription, s.packagingInfo, s.specialInstructions,
              s.originCity, s.originCountry, s.originPortAirport, s.destCity, s.destCountry, s.destPortAirport,
              s.deliveryAddress, s.borderPost, s.customsClearanceLocation, s.waybillOrBlNo,
              s.weightKg, s.weightUnit, s.volumeCbm, s.packageCount,
              s.transporterId, COALESCE(t.businessName, (SELECT t2.businessName FROM shipment_legs l2 JOIN transporters t2 ON t2.id = l2.transporterId WHERE l2.shipmentId = s.id AND l2.transporterId IS NOT NULL ORDER BY l2.legSequence ASC LIMIT 1)) as transporterName,
              s.driverId, COALESCE(d.name, (SELECT d2.name FROM shipment_legs l2 JOIN drivers d2 ON d2.id = l2.driverId WHERE l2.shipmentId = s.id AND l2.driverId IS NOT NULL ORDER BY l2.legSequence ASC LIMIT 1)) as driverName,
              COALESCE(s.vehicleReg, (SELECT v2.registrationNo FROM shipment_legs l2 JOIN vehicles v2 ON v2.id = l2.vehicleId WHERE l2.shipmentId = s.id AND l2.vehicleId IS NOT NULL ORDER BY l2.legSequence ASC LIMIT 1)) as vehicleReg,
              ${hideFinancials ? "NULL as agreedCustomerRevenue, NULL as additionalCharges, NULL as convertedRevenueUgx," : "s.agreedCustomerRevenue, s.additionalCharges, s.convertedRevenueUgx,"}
              s.currency, s.bookingDate, s.deliveryDeadline, s.actualDelivery, s.status, s.createdAt,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.shipmentId = s.id) as legCount,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.shipmentId = s.id AND l.status = 'COMPLETED') as completedLegsCount,
              (SELECT cc.status FROM customs_cases cc WHERE cc.shipmentId = s.id ORDER BY cc.createdAt DESC LIMIT 1) as customsStatus,
              (SELECT COALESCE(SUM(ci.totalAmount), 0) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED') as invoicedTotal,
              (SELECT COALESCE(SUM(ci.paidAmount), 0) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED') as invoicedPaid,
              (SELECT COALESCE(SUM(ci.balanceDue), 0) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED') as invoicedBalance
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN goods_types g ON g.id = s.goodsTypeId
       LEFT JOIN transporters t ON t.id = s.transporterId
       LEFT JOIN drivers d ON d.id = s.driverId
       WHERE ${conditions.join(" AND ")}
       ORDER BY s.createdAt DESC`
  ).all(...params);
  const enriched = rawRows.map((r) => {
    const invoicedTotal = Number(r.invoicedTotal || 0);
    const invoicedPaid = Number(r.invoicedPaid || 0);
    const invoicedBalance = Number(r.invoicedBalance || 0);
    const computedPaymentStatus = invoicedTotal <= 0 ? "NO_INVOICE" : invoicedBalance <= 0.01 ? "PAID" : invoicedPaid > 0 ? "PARTIALLY_PAID" : "UNPAID";
    return {
      ...r,
      paymentStatus: hideFinancials ? null : computedPaymentStatus
    };
  }).filter((r) => !paymentStatus ? true : r.paymentStatus === paymentStatus);
  res.json({ data: enriched, total: enriched.length });
});
router7.get("/shipments/customer/map", authenticate, authorize("CUSTOMER"), (req, res) => {
  const customerId = req.user.customerId;
  if (!customerId) {
    res.json({ data: [] });
    return;
  }
  const rows = db.prepare(`
    SELECT
      s.id,
      s.trackingNumber,
      s.originCity,
      s.destCity,
      s.status,
      COALESCE(
        (SELECT gl.latitude FROM gps_locations gl
         WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))
         ORDER BY gl.recordedAt DESC LIMIT 1),
        (SELECT te.latitude FROM tracking_events te
         WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL
         ORDER BY te.recordedAt DESC LIMIT 1)
      ) as lat,
      COALESCE(
        (SELECT gl.longitude FROM gps_locations gl
         WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))
         ORDER BY gl.recordedAt DESC LIMIT 1),
        (SELECT te.longitude FROM tracking_events te
         WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.longitude IS NOT NULL
         ORDER BY te.recordedAt DESC LIMIT 1)
      ) as lng,
      COALESCE(
        (SELECT gl.recordedAt FROM gps_locations gl
         WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))
         ORDER BY gl.recordedAt DESC LIMIT 1),
        (SELECT te.recordedAt FROM tracking_events te
         WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL
         ORDER BY te.recordedAt DESC LIMIT 1)
      ) as locationUpdatedAt,
      CASE
        WHEN EXISTS (SELECT 1 FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))) THEN 'GPS'
        WHEN EXISTS (SELECT 1 FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL) THEN 'MILESTONE'
        ELSE 'ROUTE'
      END as locationSource,
      COALESCE(
        (SELECT te.location FROM tracking_events te
         WHERE te.shipmentId = s.id AND te.isPublic = 1
         ORDER BY te.recordedAt DESC LIMIT 1),
        s.destCity
      ) as lastLocation
    FROM shipments s
    WHERE s.customerId = ?
      AND s.status NOT IN ('DELIVERED', 'CANCELLED')
    ORDER BY s.updatedAt DESC
  `).all(customerId);
  res.json({ data: rows });
});
var createShipmentSchema = z7.object({
  customerId: z7.string().optional(),
  routeId: z7.string().optional().nullable(),
  goodsTypeId: z7.string().optional().nullable(),
  bookingDate: z7.string().optional().nullable(),
  shipmentMode: z7.enum(SHIPMENT_MODES).default("ROAD"),
  cargoScope: z7.enum(CARGO_SCOPES).default("CROSS_BORDER"),
  cargoDescription: z7.string().trim().min(2).max(400),
  packagingInfo: z7.string().trim().max(240).optional().nullable(),
  specialInstructions: z7.string().trim().max(500).optional().nullable(),
  originCountry: z7.string().trim().min(2).max(80).default("Kenya"),
  originCity: z7.string().trim().min(2).max(100),
  originPortAirport: z7.string().trim().max(140).optional().nullable(),
  transitCountries: z7.string().trim().max(180).optional().nullable(),
  borderPost: z7.string().trim().max(140).optional().nullable(),
  destCountry: z7.string().trim().min(2).max(80).default("Uganda"),
  destCity: z7.string().trim().min(2).max(100),
  destPortAirport: z7.string().trim().max(140).optional().nullable(),
  deliveryAddress: z7.string().trim().max(240).optional().nullable(),
  customsClearanceLocation: z7.string().trim().max(140).optional().nullable(),
  consigneeName: z7.string().trim().max(120).optional().nullable(),
  consigneePhone: z7.string().trim().max(40).optional().nullable(),
  waybillOrBlNo: z7.string().trim().max(80).optional().nullable(),
  weightKg: z7.coerce.number().positive().optional().nullable(),
  weightUnit: z7.enum(["kg", "tonnes"]).default("kg"),
  volumeCbm: z7.coerce.number().positive().optional().nullable(),
  packageCount: z7.coerce.number().int().positive().default(1),
  agreedCustomerRevenue: z7.coerce.number().min(0).default(0),
  additionalCharges: z7.coerce.number().min(0).default(0),
  currency: z7.enum(CURRENCIES).default("UGX"),
  exchangeRate: z7.coerce.number().positive().default(1),
  deliveryDeadline: z7.string().optional().nullable(),
  transporterId: z7.string().optional().nullable(),
  driverId: z7.string().optional().nullable(),
  vehicleReg: z7.string().trim().max(40).optional().nullable(),
  notes: z7.string().trim().max(1e3).optional().nullable(),
  items: z7.array(
    z7.object({
      description: z7.string().trim().min(2),
      hsCode: z7.string().optional().nullable(),
      quantity: z7.coerce.number().int().positive().default(1),
      packageType: z7.string().optional().nullable(),
      weightKg: z7.coerce.number().optional().nullable(),
      volumeCbm: z7.coerce.number().optional().nullable(),
      declaredValue: z7.coerce.number().optional().nullable(),
      currency: z7.string().default("USD")
    })
  ).optional(),
  legs: z7.array(
    z7.object({
      transportMode: z7.enum(LEG_MODES).default("ROAD"),
      originLocation: z7.string().trim().min(2),
      originCountry: z7.string().trim().min(2).default("Uganda"),
      destLocation: z7.string().trim().min(2),
      destCountry: z7.string().trim().min(2).default("Uganda"),
      externalCarrierName: z7.string().optional().nullable(),
      plannedDeparture: z7.string().optional().nullable(),
      estimatedArrival: z7.string().optional().nullable(),
      requiredDocuments: z7.string().optional().nullable(),
      instructions: z7.string().optional().nullable()
    })
  ).optional()
});
router7.post(
  "/shipments",
  authenticate,
  authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "CUSTOMER"),
  (req, res) => {
    const parsed = createShipmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: "Invalid cargo booking payload", errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const customerId = req.user.role === "CUSTOMER" ? req.user.customerId : d.customerId;
    if (!customerId) {
      res.status(422).json({ message: "A customer must be selected for this booking." });
      return;
    }
    if (!db.prepare("SELECT id FROM customers WHERE id = ?").get(customerId)) {
      res.status(404).json({ message: "Selected customer does not exist." });
      return;
    }
    if (d.routeId && !db.prepare("SELECT id FROM routes WHERE id = ?").get(d.routeId)) {
      res.status(422).json({ message: "Selected route does not exist." });
      return;
    }
    if (d.goodsTypeId && !db.prepare("SELECT id FROM goods_types WHERE id = ?").get(d.goodsTypeId)) {
      res.status(422).json({ message: "Selected goods category does not exist." });
      return;
    }
    const transporterId = req.user.role === "CUSTOMER" ? null : d.transporterId || null;
    let driverId = req.user.role === "CUSTOMER" ? null : d.driverId || null;
    let matchedVehicleId = null;
    let resolvedVehicleReg = req.user.role === "CUSTOMER" ? null : d.vehicleReg?.trim().toUpperCase() || null;
    if (transporterId) {
      const trn = db.prepare("SELECT id, verificationStatus, isActive, businessName FROM transporters WHERE id = ?").get(transporterId);
      if (!trn || !trn.isActive || trn.verificationStatus !== "VERIFIED") {
        res.status(403).json({
          message: `Transporter Verification Gate: ${trn?.businessName || "Selected transporter"} must be active and VERIFIED before assignment.`
        });
        return;
      }
    }
    if (driverId) {
      const drv = db.prepare("SELECT id, transporterId, vehicleId, isActive, status FROM drivers WHERE id = ?").get(driverId);
      if (!drv) {
        res.status(404).json({ message: "Selected driver does not exist." });
        return;
      }
      if (!drv.isActive || drv.status === "INACTIVE") {
        res.status(422).json({ message: "Selected driver is inactive and cannot be dispatched." });
        return;
      }
      if (transporterId && drv.transporterId !== transporterId) {
        res.status(400).json({ message: "Selected driver does not belong to the chosen transporter." });
        return;
      }
      if (drv.vehicleId && !matchedVehicleId) {
        matchedVehicleId = drv.vehicleId;
        const veh = db.prepare("SELECT registrationNo, isActive, status FROM vehicles WHERE id = ?").get(drv.vehicleId);
        if (veh && (!veh.isActive || veh.status === "OUT_OF_SERVICE")) {
          res.status(422).json({ message: "Driver primary vehicle is out of service or inactive." });
          return;
        }
        if (veh && !resolvedVehicleReg) resolvedVehicleReg = veh.registrationNo;
      }
    }
    if (resolvedVehicleReg && transporterId && !matchedVehicleId) {
      const veh = db.prepare("SELECT id, isActive, status FROM vehicles WHERE transporterId = ? AND UPPER(registrationNo) = ?").get(transporterId, resolvedVehicleReg);
      if (veh) {
        if (!veh.isActive || veh.status === "OUT_OF_SERVICE") {
          res.status(422).json({ message: "Selected vehicle is out of service or inactive." });
          return;
        }
        matchedVehicleId = veh.id;
      }
    }
    const shipmentId = newId();
    const shipmentNumber = generateCode("SHP");
    const trackingNumber = generateTrackingNumber();
    const revenue = req.user.role === "CUSTOMER" ? 0 : d.agreedCustomerRevenue;
    const extraCharges = req.user.role === "CUSTOMER" ? 0 : d.additionalCharges;
    const fx = computeUgxAmount(revenue + extraCharges, d.currency, d.exchangeRate);
    const bookingDateVal = d.bookingDate ? d.bookingDate : (/* @__PURE__ */ new Date()).toISOString();
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO shipments (
          id, shipmentNumber, trackingNumber, customerId, routeId, goodsTypeId, shipmentMode, cargoScope,
          cargoDescription, packagingInfo, specialInstructions, originCountry, originCity, originPortAirport, transitCountries, borderPost,
          destCountry, destCity, destPortAirport, deliveryAddress, customsClearanceLocation,
          consigneeName, consigneePhone, waybillOrBlNo, weightKg, weightUnit, volumeCbm, packageCount,
          agreedCustomerRevenue, additionalCharges, currency, exchangeRate, convertedRevenueUgx, conversionDate,
          bookingDate, deliveryDeadline, transporterId, driverId, vehicleReg, status, operationsOfficerId, notes, createdById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?, ?)
      `).run(
        shipmentId,
        shipmentNumber,
        trackingNumber,
        customerId,
        d.routeId || null,
        d.goodsTypeId || null,
        d.shipmentMode,
        d.cargoScope,
        d.cargoDescription,
        d.packagingInfo || null,
        d.specialInstructions || null,
        d.originCountry,
        d.originCity,
        d.originPortAirport || null,
        d.transitCountries || null,
        d.borderPost || null,
        d.destCountry,
        d.destCity,
        d.destPortAirport || null,
        d.deliveryAddress || null,
        d.customsClearanceLocation || null,
        d.consigneeName || null,
        d.consigneePhone || null,
        d.waybillOrBlNo || null,
        d.weightKg ?? null,
        d.weightUnit,
        d.volumeCbm ?? null,
        d.packageCount,
        revenue,
        extraCharges,
        fx.currency,
        fx.exchangeRate,
        fx.convertedAmountUgx,
        fx.conversionDate,
        bookingDateVal,
        d.deliveryDeadline || null,
        transporterId,
        driverId,
        resolvedVehicleReg,
        req.user.role === "OPERATIONS" ? req.user.id : null,
        d.notes || null,
        req.user.id
      );
      const items = d.items && d.items.length > 0 ? d.items : [{
        description: d.cargoDescription,
        quantity: d.packageCount,
        packageType: d.packagingInfo || null,
        weightKg: d.weightKg,
        volumeCbm: d.volumeCbm,
        currency: d.currency
      }];
      const insertItem = db.prepare(`
        INSERT INTO shipment_items (id, shipmentId, description, hsCode, quantity, packageType, weightKg, volumeCbm, declaredValue, currency)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of items) {
        insertItem.run(
          newId(),
          shipmentId,
          it.description,
          it.hsCode || null,
          it.quantity || 1,
          it.packageType || null,
          it.weightKg ?? null,
          it.volumeCbm ?? null,
          it.declaredValue ?? null,
          it.currency || "USD"
        );
      }
      const legs = d.legs && d.legs.length > 0 ? d.legs : [
        {
          transportMode: d.shipmentMode === "MULTIMODAL" ? "ROAD" : d.shipmentMode,
          originLocation: d.originPortAirport || d.originCity,
          originCountry: d.originCountry,
          destLocation: d.deliveryAddress || d.destPortAirport || d.destCity,
          destCountry: d.destCountry,
          plannedDeparture: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
          estimatedArrival: d.deliveryDeadline || null
        }
      ];
      const insertLeg = db.prepare(`
        INSERT INTO shipment_legs (
          id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
          transporterId, driverId, vehicleId, externalCarrierName, plannedDeparture, estimatedArrival, requiredDocuments, instructions, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      legs.forEach((leg, idx) => {
        const useDirect = idx === 0 && transporterId;
        insertLeg.run(
          newId(),
          shipmentId,
          idx + 1,
          leg.transportMode,
          leg.originLocation,
          leg.originCountry,
          leg.destLocation,
          leg.destCountry,
          useDirect ? transporterId : null,
          useDirect ? driverId : null,
          useDirect ? matchedVehicleId : null,
          leg.externalCarrierName || null,
          leg.plannedDeparture || null,
          leg.estimatedArrival || null,
          leg.requiredDocuments || null,
          leg.instructions || null,
          useDirect ? "ASSIGNED" : "PLANNED"
        );
      });
      if (d.cargoScope !== "DOMESTIC") {
        db.prepare(`
          INSERT INTO customs_cases (id, caseNumber, shipmentId, clearanceLocation, borderPostOrPort, status)
          VALUES (?, ?, ?, ?, ?, 'DOCUMENTS_PENDING')
        `).run(
          newId(),
          generateCode("BCL-CUS"),
          shipmentId,
          d.customsClearanceLocation || d.borderPost || d.destPortAirport || d.destCity,
          d.borderPost || d.destPortAirport || null
        );
      }
      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, previousStatus, status, location, city, country, notes, isPublic, recordedById)
        VALUES (?, ?, NULL, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
      `).run(
        newId(),
        shipmentId,
        d.originPortAirport || `${d.originCity} Coordination Desk`,
        d.originCity,
        d.originCountry,
        `Cargo booking registered (${d.shipmentMode}, ${legs.length} transport leg${legs.length > 1 ? "s" : ""}).`,
        req.user.id
      );
    });
    tx();
    logAudit({
      userId: req.user.id,
      action: "CREATE_SHIPMENT",
      entity: "Shipment",
      entityId: shipmentId,
      ipAddress: getClientIp(req),
      metadata: { trackingNumber, mode: d.shipmentMode }
    });
    dispatchNotification({
      eventType: "BOOKING_CONFIRMATION",
      title: `Booking Confirmed: ${trackingNumber}`,
      message: `${d.originCity} \u2192 ${d.destCity} (${d.shipmentMode}) registered under tracking number ${trackingNumber}.`,
      entityType: "Shipment",
      entityId: shipmentId,
      customerId,
      recipientRoles: ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"],
      requestedExternalChannels: ["EMAIL"]
    });
    void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(shipmentId));
    void mirrorRowsToSupabase("shipment_items", db.prepare("SELECT * FROM shipment_items WHERE shipmentId = ?").all(shipmentId));
    void mirrorRowsToSupabase("shipment_legs", db.prepare("SELECT * FROM shipment_legs WHERE shipmentId = ?").all(shipmentId));
    void mirrorRowsToSupabase("customs_cases", db.prepare("SELECT * FROM customs_cases WHERE shipmentId = ?").all(shipmentId));
    void mirrorRowsToSupabase("tracking_events", db.prepare("SELECT * FROM tracking_events WHERE shipmentId = ?").all(shipmentId));
    res.status(201).json(db.prepare("SELECT * FROM shipments WHERE id = ?").get(shipmentId));
  }
);
router7.put("/shipments/:id", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const existing = db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Shipment not found" });
    return;
  }
  const updateSchema = z7.object({
    goodsTypeId: z7.string().optional().nullable(),
    shipmentMode: z7.enum(SHIPMENT_MODES).optional(),
    cargoScope: z7.enum(CARGO_SCOPES).optional(),
    cargoDescription: z7.string().trim().min(2).max(400).optional(),
    packagingInfo: z7.string().trim().max(240).optional().nullable(),
    specialInstructions: z7.string().trim().max(500).optional().nullable(),
    originCountry: z7.string().trim().min(2).max(80).optional(),
    originCity: z7.string().trim().min(2).max(100).optional(),
    originPortAirport: z7.string().trim().max(140).optional().nullable(),
    destCountry: z7.string().trim().min(2).max(80).optional(),
    destCity: z7.string().trim().min(2).max(100).optional(),
    destPortAirport: z7.string().trim().max(140).optional().nullable(),
    deliveryAddress: z7.string().trim().max(240).optional().nullable(),
    consigneeName: z7.string().trim().max(120).optional().nullable(),
    consigneePhone: z7.string().trim().max(40).optional().nullable(),
    waybillOrBlNo: z7.string().trim().max(80).optional().nullable(),
    weightKg: z7.coerce.number().positive().optional().nullable(),
    weightUnit: z7.enum(["kg", "tonnes"]).optional(),
    volumeCbm: z7.coerce.number().positive().optional().nullable(),
    packageCount: z7.coerce.number().int().positive().optional(),
    agreedCustomerRevenue: z7.coerce.number().min(0).optional(),
    additionalCharges: z7.coerce.number().min(0).optional(),
    currency: z7.enum(CURRENCIES).optional(),
    exchangeRate: z7.coerce.number().positive().optional(),
    deliveryDeadline: z7.string().optional().nullable(),
    notes: z7.string().trim().max(1e3).optional().nullable()
  });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid shipment update", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const nextFreight = d.agreedCustomerRevenue ?? Number(existing.agreedCustomerRevenue || 0);
  const nextAdditional = d.additionalCharges ?? Number(existing.additionalCharges || 0);
  const nextCurrency = d.currency ?? String(existing.currency || "UGX");
  const nextRate = d.exchangeRate ?? Number(existing.exchangeRate || 1);
  const fx = computeUgxAmount(nextFreight + nextAdditional, nextCurrency, nextRate);
  const entries = Object.entries(d).filter(([, v]) => v !== void 0);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(", ");
    db.prepare(
      `UPDATE shipments SET ${sets}, convertedRevenueUgx = ?, conversionDate = ?, updatedAt = datetime('now') WHERE id = ?`
    ).run(...entries.map(([, v]) => v === "" ? null : v), fx.convertedAmountUgx, fx.conversionDate, req.params.id);
  }
  const updated = db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id);
  void mirrorRowToSupabase("shipments", updated);
  logAudit({ userId: req.user.id, action: "UPDATE_SHIPMENT", entity: "Shipment", entityId: req.params.id, ipAddress: getClientIp(req), metadata: d });
  res.json(updated);
});
router7.patch("/shipments/:id/transport", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const existing = db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Shipment not found" });
    return;
  }
  const parsed = z7.object({
    transporterId: z7.string().min(1),
    driverId: z7.string().optional().nullable(),
    vehicleId: z7.string().optional().nullable(),
    vehicleReg: z7.string().trim().max(40).optional().nullable(),
    agreedCost: z7.coerce.number().min(0).optional(),
    currency: z7.enum(CURRENCIES).optional(),
    exchangeRate: z7.coerce.number().positive().optional(),
    notes: z7.string().trim().max(400).optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Select a verified transporter to assign.", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const trn = db.prepare("SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?").get(d.transporterId);
  if (!trn || !trn.isActive || trn.verificationStatus !== "VERIFIED") {
    res.status(403).json({
      message: `Transporter Verification Gate: ${trn?.businessName || "Selected transporter"} must be active and VERIFIED before assignment.`
    });
    return;
  }
  let resolvedVehicleId = d.vehicleId || null;
  let resolvedVehicleReg = d.vehicleReg?.trim().toUpperCase() || null;
  if (d.vehicleId) {
    const veh = db.prepare("SELECT id, transporterId, registrationNo, isActive, status FROM vehicles WHERE id = ?").get(d.vehicleId);
    if (!veh) {
      res.status(404).json({ message: "Selected vehicle not found." });
      return;
    }
    if (!veh.isActive || veh.status === "OUT_OF_SERVICE") {
      res.status(422).json({ message: "Selected vehicle is out of service or inactive." });
      return;
    }
    if (veh.transporterId !== d.transporterId) {
      res.status(400).json({ message: "Selected vehicle does not belong to this transporter." });
      return;
    }
    resolvedVehicleReg = veh.registrationNo;
  }
  if (d.driverId) {
    const drv = db.prepare("SELECT id, transporterId, name, vehicleId, isActive, status FROM drivers WHERE id = ?").get(d.driverId);
    if (!drv) {
      res.status(404).json({ message: "Selected driver not found." });
      return;
    }
    if (!drv.isActive || drv.status === "INACTIVE") {
      res.status(422).json({ message: "Selected driver is inactive and cannot be dispatched." });
      return;
    }
    if (drv.transporterId !== d.transporterId) {
      res.status(400).json({ message: "Selected driver is not employed by the chosen transporter." });
      return;
    }
    if (!resolvedVehicleId && drv.vehicleId) {
      const veh = db.prepare("SELECT registrationNo, isActive, status FROM vehicles WHERE id = ?").get(drv.vehicleId);
      if (veh && (!veh.isActive || veh.status === "OUT_OF_SERVICE")) {
        res.status(422).json({ message: "Driver primary vehicle is out of service or inactive." });
        return;
      }
      resolvedVehicleId = drv.vehicleId;
      if (veh && !resolvedVehicleReg) resolvedVehicleReg = veh.registrationNo;
    }
  }
  const agreedCost = d.agreedCost ?? 0;
  const currency = d.currency ?? "UGX";
  const fx = computeUgxAmount(agreedCost, currency, d.exchangeRate ?? 1);
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE shipments
      SET transporterId = ?, driverId = ?, vehicleReg = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(d.transporterId, d.driverId || null, resolvedVehicleReg, req.params.id);
    const firstLeg = db.prepare("SELECT id, status FROM shipment_legs WHERE shipmentId = ? ORDER BY legSequence ASC LIMIT 1").get(req.params.id);
    let legId = firstLeg?.id;
    if (firstLeg) {
      db.prepare(`
        UPDATE shipment_legs
        SET transporterId = ?, driverId = ?, vehicleId = ?,
            agreedCost = CASE WHEN ? > 0 THEN ? ELSE agreedCost END,
            currency = CASE WHEN ? > 0 THEN ? ELSE currency END,
            exchangeRate = CASE WHEN ? > 0 THEN ? ELSE exchangeRate END,
            convertedCostUgx = CASE WHEN ? > 0 THEN ? ELSE convertedCostUgx END,
            status = CASE WHEN status = 'PLANNED' THEN 'ASSIGNED' ELSE status END,
            updatedAt = datetime('now')
        WHERE id = ?
      `).run(
        d.transporterId,
        d.driverId || null,
        resolvedVehicleId,
        agreedCost,
        agreedCost,
        agreedCost,
        fx.currency,
        agreedCost,
        fx.exchangeRate,
        agreedCost,
        fx.convertedAmountUgx,
        firstLeg.id
      );
    } else {
      legId = newId();
      db.prepare(`
        INSERT INTO shipment_legs (
          id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
          transporterId, driverId, vehicleId, agreedCost, currency, exchangeRate, convertedCostUgx, conversionDate, status
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED')
      `).run(
        legId,
        req.params.id,
        existing.shipmentMode === "MULTIMODAL" ? "ROAD" : existing.shipmentMode,
        existing.originCity,
        existing.originCountry,
        existing.destCity,
        existing.destCountry,
        d.transporterId,
        d.driverId || null,
        resolvedVehicleId,
        agreedCost,
        fx.currency,
        fx.exchangeRate,
        fx.convertedAmountUgx,
        fx.conversionDate
      );
    }
    if (agreedCost > 0) {
      db.prepare(`
        INSERT INTO transporter_assignments (
          id, assignmentNumber, shipmentId, shipmentLegId, transporterId, vehicleId, driverId,
          agreedAmount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          awardMethod, approvalRationale, approvedById, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DIRECT_ASSIGNMENT', ?, ?, 'ASSIGNED')
      `).run(
        newId(),
        generateCode("BCL-ASG"),
        req.params.id,
        legId,
        d.transporterId,
        resolvedVehicleId,
        d.driverId || null,
        agreedCost,
        fx.currency,
        fx.exchangeRate,
        fx.convertedAmountUgx,
        fx.conversionDate,
        d.notes || `Direct assignment to ${trn.businessName}`,
        req.user.id
      );
    }
    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, shipmentLegId, previousStatus, status, location, notes, isPublic, recordedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      newId(),
      req.params.id,
      legId,
      String(existing.status),
      String(existing.status),
      `${existing.originCity || "Bainz Dispatch"}`,
      `Assigned transporter: ${trn.businessName}${resolvedVehicleReg ? ` (${resolvedVehicleReg})` : ""}.${d.notes ? ` ${d.notes}` : ""}`,
      req.user.id
    );
  });
  tx();
  void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
  if (ioRef2) ioRef2.to(`shipment:${req.params.id}`).emit("shipment_updated", { shipmentId: req.params.id });
  logAudit({ userId: req.user.id, action: "ASSIGN_SHIPMENT_TRANSPORT", entity: "Shipment", entityId: req.params.id, ipAddress: getClientIp(req), metadata: d });
  res.json(db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
});
router7.get("/shipments/:id", authenticate, (req, res) => {
  if (!canUserAccessShipment(req.user, req.params.id)) {
    res.status(403).json({ message: "You do not have permission to view this shipment." });
    return;
  }
  const shipment = db.prepare(
    `SELECT s.*, c.customerCode, c.companyName as customerName, c.contactPerson as customerContact,
              c.phone as customerPhone, c.email as customerEmail, c.address as customerAddress, c.country as customerCountry,
              g.name as goodsTypeName, r.name as routeName, u.name as operationsOfficerName,
              COALESCE(t.businessName, (SELECT t2.businessName FROM shipment_legs l2 JOIN transporters t2 ON t2.id = l2.transporterId WHERE l2.shipmentId = s.id AND l2.transporterId IS NOT NULL ORDER BY l2.legSequence ASC LIMIT 1)) as transporterName,
              COALESCE(d.name, (SELECT d2.name FROM shipment_legs l2 JOIN drivers d2 ON d2.id = l2.driverId WHERE l2.shipmentId = s.id AND l2.driverId IS NOT NULL ORDER BY l2.legSequence ASC LIMIT 1)) as driverName
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN goods_types g ON g.id = s.goodsTypeId
       LEFT JOIN routes r ON r.id = s.routeId
       LEFT JOIN users u ON u.id = s.operationsOfficerId
       LEFT JOIN transporters t ON t.id = s.transporterId
       LEFT JOIN drivers d ON d.id = s.driverId
       WHERE s.id = ?`
  ).get(req.params.id);
  if (!shipment) {
    res.status(404).json({ message: "Shipment not found" });
    return;
  }
  const role = req.user.role;
  const isInternal = ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"].includes(role);
  const canSeeCustomerFinance = isInternal || role === "CUSTOMER";
  const items = db.prepare("SELECT * FROM shipment_items WHERE shipmentId = ? ORDER BY createdAt ASC").all(req.params.id);
  const legs = db.prepare(
    `SELECT l.*, t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              v.registrationNo as vehicleReg, v.type as vehicleType,
              d.name as driverName, d.phone as driverPhone
       FROM shipment_legs l
       LEFT JOIN transporters t ON t.id = l.transporterId
       LEFT JOIN vehicles v ON v.id = l.vehicleId
       LEFT JOIN drivers d ON d.id = l.driverId
       WHERE l.shipmentId = ?
       ORDER BY l.legSequence ASC`
  ).all(req.params.id);
  const customsCases = db.prepare(
    `SELECT cc.*, ca.companyName as clearingAgentName, ca.phone as clearingAgentPhone
       FROM customs_cases cc
       LEFT JOIN clearing_agents ca ON ca.id = cc.clearingAgentId
       WHERE cc.shipmentId = ?
       ORDER BY cc.createdAt DESC`
  ).all(req.params.id);
  const docFilter = role === "CUSTOMER" ? "AND sd.isCustomerVisible = 1" : "";
  const documents = db.prepare(
    `SELECT sd.*, u.name as uploadedByName
       FROM shipment_documents sd
       LEFT JOIN users u ON u.id = sd.uploadedById
       WHERE sd.shipmentId = ? ${docFilter}
       ORDER BY sd.createdAt DESC`
  ).all(req.params.id);
  const trackFilter = role === "CUSTOMER" ? "AND te.isPublic = 1" : "";
  const trackingEvents = db.prepare(
    `SELECT te.*, u.name as recordedByName
       FROM tracking_events te
       LEFT JOIN users u ON u.id = te.recordedById
       WHERE te.shipmentId = ? ${trackFilter}
       ORDER BY te.recordedAt DESC`
  ).all(req.params.id);
  const gpsConsentFilter = role === "CUSTOMER" ? "AND gl.consentVerified = 1" : "";
  const gpsLocations = db.prepare(
    `SELECT gl.*, v.registrationNo as vehicleReg, d.name as driverName
       FROM gps_locations gl
       LEFT JOIN vehicles v ON v.id = gl.vehicleId
       LEFT JOIN drivers d ON d.id = gl.driverId
       WHERE gl.shipmentId = ? ${gpsConsentFilter}
         AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))
       ORDER BY gl.recordedAt DESC LIMIT 50`
  ).all(req.params.id);
  const deliveryConfirmations = db.prepare(
    `SELECT dc.*, u.name as confirmedByName
       FROM delivery_confirmations dc
       LEFT JOIN users u ON u.id = dc.confirmedById
       WHERE dc.shipmentId = ?
       ORDER BY dc.deliveredAt DESC`
  ).all(req.params.id);
  let assignments = [];
  let economics = null;
  let invoices = [];
  let payments = [];
  let expenses = [];
  let paymentStatus = null;
  if (canSeeCustomerFinance) {
    const rawInvoices = db.prepare(`SELECT * FROM customer_invoices WHERE shipmentId = ? ORDER BY createdAt DESC`).all(req.params.id);
    invoices = rawInvoices.map((inv) => ({
      ...inv,
      items: db.prepare(`SELECT * FROM customer_invoice_items WHERE invoiceId = ?`).all(inv.id)
    }));
    payments = db.prepare(
      `SELECT cp.*, ci.invoiceNumber, u.name as recordedByName
         FROM customer_payments cp
         JOIN customer_invoices ci ON ci.id = cp.invoiceId
         LEFT JOIN users u ON u.id = cp.recordedById
         WHERE ci.shipmentId = ?
         ORDER BY cp.paymentDate DESC, cp.createdAt DESC`
    ).all(req.params.id);
    const activeInvoices = rawInvoices.filter((i) => i.status !== "CANCELLED");
    const invTotal = activeInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
    const invPaid = activeInvoices.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
    const invBal = activeInvoices.reduce((s, i) => s + Number(i.balanceDue || 0), 0);
    paymentStatus = invTotal <= 0 ? "NO_INVOICE" : invBal <= 0.01 ? "PAID" : invPaid > 0 ? "PARTIALLY_PAID" : "UNPAID";
  }
  if (isInternal) {
    assignments = db.prepare(
      `SELECT ta.*, t.businessName as transporterName, v.registrationNo as vehicleReg, d.name as driverName
         FROM transporter_assignments ta
         JOIN transporters t ON t.id = ta.transporterId
         LEFT JOIN vehicles v ON v.id = ta.vehicleId
         LEFT JOIN drivers d ON d.id = ta.driverId
         WHERE ta.shipmentId = ?
         ORDER BY ta.assignedAt DESC`
    ).all(req.params.id);
    expenses = db.prepare(`SELECT * FROM shipment_expenses WHERE shipmentId = ? ORDER BY expenseDate DESC`).all(req.params.id);
    const billedRow = db.prepare(`SELECT COALESCE(SUM(convertedTotalUgx), 0) as billedUgx, COALESCE(SUM(paidAmount * exchangeRate), 0) as receivedUgx FROM customer_invoices WHERE shipmentId = ? AND status != 'CANCELLED'`).get(req.params.id);
    const trnRow = db.prepare(`SELECT COALESCE(SUM(convertedAmountUgx), 0) as accruedUgx, COALESCE(SUM(paidAmount * exchangeRate), 0) as paidUgx FROM transporter_invoices WHERE shipmentId = ? AND status != 'CANCELLED'`).get(req.params.id);
    const expRow = db.prepare(
      `SELECT
           COALESCE(SUM(CASE WHEN category IN ('CLEARING_AGENT','CUSTOMS_DUTIES') THEN convertedAmountUgx ELSE 0 END), 0) as clearingUgx,
           COALESCE(SUM(CASE WHEN category IN ('HANDLING_STORAGE','PORT_AIRPORT_CHARGES') THEN convertedAmountUgx ELSE 0 END), 0) as handlingUgx,
           COALESCE(SUM(CASE WHEN category NOT IN ('CLEARING_AGENT','CUSTOMS_DUTIES','HANDLING_STORAGE','PORT_AIRPORT_CHARGES') THEN convertedAmountUgx ELSE 0 END), 0) as otherUgx,
           COALESCE(SUM(convertedAmountUgx), 0) as totalExpAccruedUgx,
           COALESCE(SUM(paidAmount * exchangeRate), 0) as totalExpPaidUgx
         FROM shipment_expenses WHERE shipmentId = ?`
    ).get(req.params.id);
    const revenueUgx = billedRow.billedUgx > 0 ? billedRow.billedUgx : Number(shipment.convertedRevenueUgx || 0);
    const totalAccruedCostsUgx = trnRow.accruedUgx + expRow.totalExpAccruedUgx;
    const totalPaidCostsUgx = trnRow.paidUgx + expRow.totalExpPaidUgx;
    const grossContributionAccruedUgx = revenueUgx - totalAccruedCostsUgx;
    const cashContributionUgx = billedRow.receivedUgx - totalPaidCostsUgx;
    economics = {
      billedRevenueUgx: billedRow.billedUgx,
      agreedRevenueUgx: Number(shipment.convertedRevenueUgx || 0),
      cashReceivedUgx: billedRow.receivedUgx,
      transporterAccruedUgx: trnRow.accruedUgx,
      transporterPaidUgx: trnRow.paidUgx,
      clearingAccruedUgx: expRow.clearingUgx,
      handlingAccruedUgx: expRow.handlingUgx,
      otherExpensesAccruedUgx: expRow.otherUgx,
      totalAccruedCostsUgx,
      totalPaidCostsUgx,
      grossContributionAccruedUgx,
      grossMarginPct: revenueUgx > 0 ? Number((grossContributionAccruedUgx / revenueUgx * 100).toFixed(1)) : 0,
      cashContributionUgx
    };
  }
  const safeShipment = { ...shipment, paymentStatus };
  if (["DRIVER", "CLEARING_AGENT", "TRANSPORTER_ADMIN"].includes(role)) {
    delete safeShipment.agreedCustomerRevenue;
    delete safeShipment.additionalCharges;
    delete safeShipment.convertedRevenueUgx;
  }
  res.json({
    shipment: safeShipment,
    customer: {
      id: shipment.customerId,
      customerCode: shipment.customerCode,
      companyName: shipment.customerName,
      contactPerson: shipment.customerContact,
      phone: shipment.customerPhone,
      email: shipment.customerEmail,
      address: shipment.customerAddress,
      country: shipment.customerCountry
    },
    items,
    legs: ["DRIVER", "CUSTOMER", "CLEARING_AGENT"].includes(role) ? legs.map(({ agreedCost: _a, convertedCostUgx: _c, ...rest }) => rest) : legs,
    customsCases,
    documents,
    trackingEvents,
    gpsLocations,
    deliveryConfirmations,
    assignments,
    invoices,
    payments,
    expenses,
    economics
  });
});
router7.post("/shipments/:id/legs", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = z7.object({
    transportMode: z7.enum(LEG_MODES).default("ROAD"),
    originLocation: z7.string().trim().min(2),
    originCountry: z7.string().trim().min(2).default("Uganda"),
    destLocation: z7.string().trim().min(2),
    destCountry: z7.string().trim().min(2).default("Uganda"),
    transporterId: z7.string().optional().nullable(),
    externalCarrierName: z7.string().optional().nullable(),
    plannedDeparture: z7.string().optional().nullable(),
    estimatedArrival: z7.string().optional().nullable(),
    agreedCost: z7.coerce.number().min(0).default(0),
    currency: z7.enum(CURRENCIES).default("UGX"),
    exchangeRate: z7.coerce.number().positive().default(1),
    requiredDocuments: z7.string().optional().nullable(),
    instructions: z7.string().optional().nullable()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid transport leg details", errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare("SELECT id FROM shipments WHERE id = ?").get(req.params.id)) {
    res.status(404).json({ message: "Shipment not found" });
    return;
  }
  if (d.transporterId) {
    const trn = db.prepare("SELECT verificationStatus, businessName FROM transporters WHERE id = ?").get(d.transporterId);
    if (!trn || trn.verificationStatus !== "VERIFIED") {
      res.status(403).json({
        message: `Transporter Verification Gate: ${trn?.businessName || "Selected transporter"} must be VERIFIED before cargo assignment.`
      });
      return;
    }
  }
  const maxSeq = db.prepare("SELECT COALESCE(MAX(legSequence), 0) as m FROM shipment_legs WHERE shipmentId = ?").get(req.params.id).m;
  const id = newId();
  const fx = computeUgxAmount(d.agreedCost, d.currency, d.exchangeRate);
  db.prepare(`
    INSERT INTO shipment_legs (
      id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
      transporterId, externalCarrierName, plannedDeparture, estimatedArrival,
      agreedCost, currency, exchangeRate, convertedCostUgx, conversionDate,
      status, requiredDocuments, instructions
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.params.id,
    maxSeq + 1,
    d.transportMode,
    d.originLocation,
    d.originCountry,
    d.destLocation,
    d.destCountry,
    d.transporterId || null,
    d.externalCarrierName || null,
    d.plannedDeparture || null,
    d.estimatedArrival || null,
    d.agreedCost,
    fx.currency,
    fx.exchangeRate,
    fx.convertedAmountUgx,
    fx.conversionDate,
    d.transporterId ? "ASSIGNED" : "PLANNED",
    d.requiredDocuments || null,
    d.instructions || null
  );
  void mirrorRowToSupabase("shipment_legs", db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(id));
  logAudit({ userId: req.user.id, action: "ADD_SHIPMENT_LEG", entity: "ShipmentLeg", entityId: id, ipAddress: getClientIp(req) });
  res.status(201).json(db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(id));
});
router7.patch(
  "/shipments/:id/legs/:legId",
  authenticate,
  authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN", "DRIVER"),
  (req, res) => {
    if (!canUserAccessLeg(req.user, req.params.legId)) {
      res.status(403).json({ message: "You are not authorized to update this transport leg." });
      return;
    }
    const parsed = z7.object({
      transporterId: z7.string().optional().nullable(),
      vehicleId: z7.string().optional().nullable(),
      driverId: z7.string().optional().nullable(),
      status: z7.enum(LEG_STATUSES).optional(),
      actualDeparture: z7.string().optional().nullable(),
      actualArrival: z7.string().optional().nullable(),
      estimatedArrival: z7.string().optional().nullable(),
      gpsSharingConsent: z7.boolean().optional(),
      instructions: z7.string().optional().nullable()
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: "Invalid leg update" });
      return;
    }
    const d = parsed.data;
    const existingLeg = db.prepare("SELECT * FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(req.params.legId, req.params.id);
    if (!existingLeg) {
      res.status(404).json({ message: "Transport leg not found" });
      return;
    }
    if (d.transporterId && ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(req.user.role)) {
      const trn = db.prepare("SELECT verificationStatus, businessName, isActive FROM transporters WHERE id = ?").get(d.transporterId);
      if (!trn || !trn.isActive || trn.verificationStatus !== "VERIFIED") {
        res.status(403).json({ message: `Transporter ${trn?.businessName || ""} must be active and VERIFIED. Complete compliance verification first.` });
        return;
      }
    }
    const effectiveTransporterId = ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(req.user.role) && d.transporterId !== void 0 ? d.transporterId || null : existingLeg.transporterId;
    if (d.vehicleId) {
      const veh = db.prepare("SELECT id, transporterId, isActive, status FROM vehicles WHERE id = ?").get(d.vehicleId);
      if (!veh) {
        res.status(404).json({ message: "Selected vehicle not found." });
        return;
      }
      if (!veh.isActive || veh.status === "OUT_OF_SERVICE") {
        res.status(422).json({ message: "Selected vehicle is out of service or inactive." });
        return;
      }
      if (effectiveTransporterId && veh.transporterId !== effectiveTransporterId) {
        res.status(400).json({ message: "Selected vehicle does not belong to the assigned transporter." });
        return;
      }
    }
    if (d.driverId) {
      const drv = db.prepare("SELECT id, transporterId, isActive, status FROM drivers WHERE id = ?").get(d.driverId);
      if (!drv) {
        res.status(404).json({ message: "Selected driver not found." });
        return;
      }
      if (!drv.isActive || drv.status === "INACTIVE") {
        res.status(422).json({ message: "Selected driver is inactive and cannot be assigned." });
        return;
      }
      if (effectiveTransporterId && drv.transporterId !== effectiveTransporterId) {
        res.status(400).json({ message: "Selected driver is not employed by the assigned transporter." });
        return;
      }
    }
    const allowedPayload = req.user.role === "DRIVER" ? {
      status: d.status,
      actualDeparture: d.actualDeparture,
      actualArrival: d.actualArrival,
      gpsSharingConsent: d.gpsSharingConsent
    } : req.user.role === "TRANSPORTER_ADMIN" ? {
      vehicleId: d.vehicleId,
      driverId: d.driverId,
      status: d.status,
      actualDeparture: d.actualDeparture,
      actualArrival: d.actualArrival,
      gpsSharingConsent: d.gpsSharingConsent
    } : d;
    const entries = Object.entries(allowedPayload).filter(([, v]) => v !== void 0);
    if (entries.length > 0) {
      const sets = entries.map(([k]) => `${k} = ?`).join(", ");
      db.prepare(`UPDATE shipment_legs SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([k, v]) => k === "gpsSharingConsent" ? v ? 1 : 0 : v === "" ? null : v),
        req.params.legId
      );
    }
    const shipment = db.prepare("SELECT trackingNumber, customerId, manualStatusOverride FROM shipments WHERE id = ?").get(req.params.id);
    if (d.status && !shipment.manualStatusOverride) {
      const derived = deriveOverallShipmentStatus(req.params.id);
      if (derived) {
        db.prepare(`UPDATE shipments SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(derived, req.params.id);
      }
    }
    if (d.status && d.status !== existingLeg.status) {
      const mapLegToTrack = {
        COLLECTED: "CARGO_COLLECTED",
        IN_TRANSIT: "IN_TRANSIT",
        ARRIVED: "DESTINATION_ARRIVAL",
        COMPLETED: "DESTINATION_ARRIVAL",
        DELAYED: "DELAYED",
        EXCEPTION: "EXCEPTION_REPORTED"
      };
      const trackStatus = mapLegToTrack[d.status];
      if (trackStatus) {
        db.prepare(`
          INSERT INTO tracking_events (id, shipmentId, shipmentLegId, status, location, isIncident, notes, isPublic, recordedById)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        `).run(
          newId(),
          req.params.id,
          req.params.legId,
          trackStatus,
          d.status === "COLLECTED" ? existingLeg.originLocation : existingLeg.destLocation,
          d.status === "DELAYED" || d.status === "EXCEPTION" ? 1 : 0,
          `Leg (${existingLeg.originLocation} \u2192 ${existingLeg.destLocation}) updated to ${d.status.replace(/_/g, " ")}.`,
          req.user.id
        );
      }
      if (d.status === "COLLECTED" || d.status === "IN_TRANSIT" || d.status === "DELAYED") {
        dispatchNotification({
          eventType: d.status === "DELAYED" ? "SHIPMENT_DELAY" : d.status === "COLLECTED" ? "CARGO_COLLECTION" : "SHIPMENT_DISPATCH",
          title: `Shipment ${shipment.trackingNumber}: ${d.status.replace(/_/g, " ")}`,
          message: `Transport leg ${existingLeg.originLocation} \u2192 ${existingLeg.destLocation} is now ${d.status.replace(/_/g, " ")}.`,
          entityType: "Shipment",
          entityId: req.params.id,
          customerId: shipment.customerId,
          recipientRoles: ["OPERATIONS", "MANAGEMENT"]
        });
      }
    }
    if (ioRef2) {
      ioRef2.to(`shipment:${req.params.id}`).emit("shipment_updated", { shipmentId: req.params.id, legId: req.params.legId });
    }
    void mirrorRowToSupabase("shipment_legs", db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(req.params.legId));
    void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
    logAudit({ userId: req.user.id, action: "UPDATE_SHIPMENT_LEG", entity: "ShipmentLeg", entityId: req.params.legId, ipAddress: getClientIp(req), metadata: allowedPayload });
    res.json(db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(req.params.legId));
  }
);
router7.patch("/shipments/:id/status", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"), (req, res) => {
  const parsed = z7.object({
    status: z7.enum(SHIPMENT_STATUSES),
    reason: z7.string().trim().min(3).max(400),
    location: z7.string().trim().max(160).optional().nullable(),
    clearManualOverride: z7.boolean().optional()
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Status and reason are required for manual override." });
    return;
  }
  if (parsed.data.status === "DELIVERED") {
    res.status(422).json({ message: "Record a Delivery Confirmation (POD) in the Delivery Confirmation tab to mark a shipment as Delivered." });
    return;
  }
  const existing = db.prepare("SELECT id, status FROM shipments WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Shipment not found" });
    return;
  }
  db.prepare(`
    UPDATE shipments SET status = ?, manualStatusOverride = ?, updatedAt = datetime('now') WHERE id = ?
  `).run(parsed.data.status, parsed.data.clearManualOverride ? 0 : 1, req.params.id);
  db.prepare(`
    INSERT INTO tracking_events (id, shipmentId, previousStatus, status, location, notes, isPublic, recordedById)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    newId(),
    req.params.id,
    existing.status,
    parsed.data.status,
    parsed.data.location || "Bainz Operations Control",
    `Operations update: ${parsed.data.reason}`,
    req.user.id
  );
  void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
  logAudit({ userId: req.user.id, action: "MANUAL_STATUS_OVERRIDE", entity: "Shipment", entityId: req.params.id, ipAddress: getClientIp(req), metadata: { ...parsed.data, previousStatus: existing.status } });
  if (ioRef2) ioRef2.to(`shipment:${req.params.id}`).emit("shipment_updated", { shipmentId: req.params.id });
  res.json(db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
});
router7.post(
  "/shipments/:id/tracking",
  authenticate,
  authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "CLEARING_AGENT", "TRANSPORTER_ADMIN", "DRIVER"),
  (req, res) => {
    if (!canUserAccessShipment(req.user, req.params.id)) {
      res.status(403).json({ message: "Access denied" });
      return;
    }
    const parsed = z7.object({
      shipmentLegId: z7.string().optional().nullable(),
      status: z7.enum(SHIPMENT_STATUSES),
      location: z7.string().trim().min(2).max(160),
      city: z7.string().trim().max(100).optional().nullable(),
      country: z7.string().trim().max(80).optional().nullable(),
      latitude: z7.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z7.coerce.number().min(-180).max(180).optional().nullable(),
      isIncident: z7.boolean().default(false),
      notes: z7.string().trim().max(600).optional().nullable(),
      isPublic: z7.boolean().default(true),
      recordedAt: z7.string().optional().nullable()
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: "Invalid tracking milestone", errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (d.status === "DELIVERED") {
      res.status(422).json({ message: "Use the Delivery Confirmation tab to confirm final delivery with recipient POD." });
      return;
    }
    if (d.status === "CANCELLED" && !["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(req.user.role)) {
      res.status(403).json({ message: "Only Operations Desk or Management can cancel a shipment." });
      return;
    }
    const shp = db.prepare("SELECT trackingNumber, customerId, status, manualStatusOverride FROM shipments WHERE id = ?").get(req.params.id);
    if (!shp) {
      res.status(404).json({ message: "Shipment not found" });
      return;
    }
    if (d.shipmentLegId) {
      if (!db.prepare("SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(d.shipmentLegId, req.params.id)) {
        res.status(404).json({ message: "Transport leg not found for this shipment" });
        return;
      }
      if (["DRIVER", "TRANSPORTER_ADMIN"].includes(req.user.role) && !canUserAccessLeg(req.user, d.shipmentLegId)) {
        res.status(403).json({ message: "You are not authorized to record tracking updates for this transport leg." });
        return;
      }
    }
    const id = newId();
    const recordedAtVal = d.recordedAt ? new Date(d.recordedAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, shipmentLegId, previousStatus, status, location, city, country, latitude, longitude, isIncident, notes, isPublic, recordedById, recordedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.params.id,
      d.shipmentLegId || null,
      shp.status,
      d.status,
      d.location,
      d.city || null,
      d.country || null,
      d.latitude ?? null,
      d.longitude ?? null,
      d.isIncident ? 1 : 0,
      d.notes || null,
      d.isPublic ? 1 : 0,
      req.user.id,
      recordedAtVal
    );
    if (!shp.manualStatusOverride) {
      db.prepare(`UPDATE shipments SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(d.status, req.params.id);
    }
    if (d.isIncident || d.status === "DELAYED" || d.status === "EXCEPTION_REPORTED") {
      dispatchNotification({
        eventType: "SHIPMENT_DELAY",
        title: `Incident / Delay Reported: ${shp.trackingNumber}`,
        message: `${d.location}: ${d.notes || d.status}`,
        entityType: "Shipment",
        entityId: req.params.id,
        customerId: shp.customerId,
        recipientRoles: ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"]
      });
    }
    if (ioRef2) ioRef2.to(`shipment:${req.params.id}`).emit("shipment_updated", { shipmentId: req.params.id });
    void mirrorRowToSupabase("tracking_events", db.prepare("SELECT * FROM tracking_events WHERE id = ?").get(id));
    void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
    logAudit({ userId: req.user.id, action: "ADD_TRACKING_EVENT", entity: "TrackingEvent", entityId: id, ipAddress: getClientIp(req), metadata: { previousStatus: shp.status, status: d.status, location: d.location } });
    res.status(201).json(db.prepare("SELECT * FROM tracking_events WHERE id = ?").get(id));
  }
);
router7.post(
  "/shipments/:id/gps",
  authenticate,
  authorize("DRIVER", "SUPER_ADMIN", "OPERATIONS"),
  (req, res) => {
    if (!canUserAccessShipment(req.user, req.params.id)) {
      res.status(403).json({ message: "Access denied" });
      return;
    }
    const parsed = z7.object({
      shipmentLegId: z7.string().min(1),
      latitude: z7.coerce.number().min(-90).max(90),
      longitude: z7.coerce.number().min(-180).max(180),
      accuracyMeters: z7.coerce.number().optional().nullable(),
      speedKmh: z7.coerce.number().optional().nullable(),
      heading: z7.coerce.number().optional().nullable(),
      consentVerified: z7.boolean()
    }).safeParse(req.body);
    if (!parsed.success || !parsed.data.consentVerified) {
      res.status(400).json({ message: "Explicit location-sharing consent and valid real GPS coordinates are required." });
      return;
    }
    const leg = db.prepare("SELECT id, status, vehicleId, driverId FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(
      parsed.data.shipmentLegId,
      req.params.id
    );
    if (!leg) {
      res.status(404).json({ message: "Transport leg not found." });
      return;
    }
    if (req.user.role === "DRIVER" && leg.driverId !== req.user.driverId) {
      res.status(403).json({ message: "You can only share GPS for your own assigned transport leg." });
      return;
    }
    if (!["ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELAYED"].includes(leg.status)) {
      res.status(400).json({ message: "Location sharing is only permitted while an authorized transport leg is active." });
      return;
    }
    const id = newId();
    db.prepare(`
      INSERT INTO gps_locations (id, shipmentId, shipmentLegId, vehicleId, driverId, latitude, longitude, accuracyMeters, speedKmh, heading, source, consentVerified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRIVER_DEVICE', 1)
    `).run(
      id,
      req.params.id,
      leg.id,
      leg.vehicleId,
      leg.driverId,
      parsed.data.latitude,
      parsed.data.longitude,
      parsed.data.accuracyMeters ?? null,
      parsed.data.speedKmh ?? null,
      parsed.data.heading ?? null
    );
    db.prepare("UPDATE shipment_legs SET gpsSharingConsent = 1 WHERE id = ?").run(leg.id);
    if (ioRef2) {
      ioRef2.to(`shipment:${req.params.id}`).emit("gps_update", {
        shipmentId: req.params.id,
        shipmentLegId: leg.id,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        recordedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    void mirrorRowToSupabase("gps_locations", db.prepare("SELECT * FROM gps_locations WHERE id = ?").get(id));
    res.status(201).json(db.prepare("SELECT * FROM gps_locations WHERE id = ?").get(id));
  }
);
router7.post("/shipments/:id/gps/stop", authenticate, authorize("DRIVER", "SUPER_ADMIN", "OPERATIONS"), (req, res) => {
  if (!canUserAccessShipment(req.user, req.params.id)) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  const parsed = z7.object({ shipmentLegId: z7.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "A valid transport leg is required." });
    return;
  }
  const leg = db.prepare("SELECT id, driverId FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(parsed.data.shipmentLegId, req.params.id);
  if (!leg) {
    res.status(404).json({ message: "Transport leg not found." });
    return;
  }
  if (req.user.role === "DRIVER" && leg.driverId !== req.user.driverId) {
    res.status(403).json({ message: "You can only stop GPS sharing for your own assigned transport leg." });
    return;
  }
  db.prepare("UPDATE shipment_legs SET gpsSharingConsent = 0, updatedAt = datetime('now') WHERE id = ?").run(parsed.data.shipmentLegId);
  if (ioRef2) ioRef2.to(`shipment:${req.params.id}`).emit("gps_stopped", { shipmentId: req.params.id, shipmentLegId: parsed.data.shipmentLegId });
  res.json({ success: true, locationSharing: false });
});
router7.post(
  "/shipments/:id/documents",
  authenticate,
  authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE", "CLEARING_AGENT", "TRANSPORTER_ADMIN", "DRIVER"),
  uploadLimiter,
  uploadDoc.single("file"),
  async (req, res) => {
    if (!canUserAccessShipment(req.user, req.params.id)) {
      if (req.file) fs7.unlink(req.file.path, () => {
      });
      res.status(403).json({ message: "Access denied" });
      return;
    }
    if (!req.file) {
      res.status(400).json({ message: "Please attach a PDF, JPEG, PNG, or WebP file." });
      return;
    }
    const magic = verifyFileMagicBytes(req.file.path);
    if (!magic.valid) {
      fs7.unlink(req.file.path, () => {
      });
      res.status(415).json({ message: "Invalid file signature. Only genuine PDF, JPEG, PNG, or WebP files are accepted." });
      return;
    }
    const parsed = z7.object({
      docType: z7.enum(DOCUMENT_TYPES),
      title: z7.string().trim().min(2).max(160),
      referenceNo: z7.string().trim().max(100).optional().nullable(),
      customsCaseId: z7.string().optional().nullable(),
      shipmentLegId: z7.string().optional().nullable(),
      expiryDate: z7.string().optional().nullable(),
      isCustomerVisible: z7.union([z7.boolean(), z7.string()]).optional(),
      notes: z7.string().trim().max(400).optional().nullable()
    }).safeParse(req.body);
    if (!parsed.success) {
      fs7.unlink(req.file.path, () => {
      });
      res.status(422).json({ message: "Invalid document metadata", errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (d.customsCaseId && !db.prepare("SELECT id FROM customs_cases WHERE id = ? AND shipmentId = ?").get(d.customsCaseId, req.params.id)) {
      fs7.unlink(req.file.path, () => {
      });
      res.status(422).json({ message: "Selected customs case does not belong to this shipment." });
      return;
    }
    if (d.shipmentLegId) {
      if (!db.prepare("SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(d.shipmentLegId, req.params.id)) {
        fs7.unlink(req.file.path, () => {
        });
        res.status(422).json({ message: "Selected transport leg does not belong to this shipment." });
        return;
      }
      if (["DRIVER", "TRANSPORTER_ADMIN"].includes(req.user.role) && !canUserAccessLeg(req.user, d.shipmentLegId)) {
        fs7.unlink(req.file.path, () => {
        });
        res.status(403).json({ message: "You are not authorized to attach documents to this transport leg." });
        return;
      }
    }
    const isVisible = d.isCustomerVisible === false || d.isCustomerVisible === "false" || d.isCustomerVisible === "0" ? 0 : 1;
    const id = newId();
    const detectedMime = magic.detectedMime || req.file.mimetype;
    const storagePath = `shipments/${req.params.id}/${req.file.filename}`;
    const uploadRes = await uploadToSupabaseBucket({
      bucket: SUPABASE_BUCKETS.shipmentDocuments,
      storagePath,
      localFilePath: req.file.path,
      contentType: detectedMime
    });
    db.prepare(`
      INSERT INTO shipment_documents (
        id, shipmentId, customsCaseId, shipmentLegId, docType, title, referenceNo,
        fileName, originalName, mimeType, sizeBytes, storageBucket, storagePath, expiryDate, isCustomerVisible, notes, uploadedById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.params.id,
      d.customsCaseId || null,
      d.shipmentLegId || null,
      d.docType,
      d.title,
      d.referenceNo || null,
      req.file.filename,
      req.file.originalname,
      detectedMime,
      req.file.size,
      SUPABASE_BUCKETS.shipmentDocuments,
      uploadRes.uploaded ? storagePath : null,
      d.expiryDate || null,
      isVisible,
      d.notes || null,
      req.user.id
    );
    const savedDoc = db.prepare("SELECT * FROM shipment_documents WHERE id = ?").get(id);
    void mirrorRowToSupabase("shipment_documents", savedDoc);
    logAudit({ userId: req.user.id, action: "UPLOAD_SHIPMENT_DOC", entity: "ShipmentDocument", entityId: id, ipAddress: getClientIp(req), metadata: { docType: d.docType, supabaseUploaded: uploadRes.uploaded } });
    res.status(201).json(savedDoc);
  }
);
router7.get("/shipments/:id/documents/:docId/file", authenticate, async (req, res) => {
  if (!canUserAccessShipment(req.user, req.params.id)) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  const doc = db.prepare("SELECT * FROM shipment_documents WHERE id = ? AND shipmentId = ?").get(req.params.docId, req.params.id);
  if (!doc) {
    res.status(404).json({ message: "Document not found" });
    return;
  }
  if (req.user.role === "CUSTOMER" && !doc.isCustomerVisible) {
    res.status(403).json({ message: "This internal document is not authorized for customer download." });
    return;
  }
  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
  const safeName = path4.basename(doc.fileName);
  const fullPath = path4.resolve(DOCS_UPLOAD_DIR, safeName);
  const rel = path4.relative(DOCS_UPLOAD_DIR, fullPath);
  if (rel.startsWith("..") || path4.isAbsolute(rel)) {
    res.status(404).json({ message: "Document not found" });
    return;
  }
  if (fs7.existsSync(fullPath)) {
    res.sendFile(fullPath);
    return;
  }
  if (doc.storageBucket && doc.storagePath) {
    const cloudBuf = await downloadFromSupabaseBucket(doc.storageBucket, doc.storagePath);
    if (cloudBuf) {
      res.send(cloudBuf);
      return;
    }
  }
  res.status(404).json({ message: "Document file missing on disk and cloud storage" });
});
router7.patch("/shipments/:id/documents/:docId", authenticate, authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"), (req, res) => {
  const existing = db.prepare("SELECT id FROM shipment_documents WHERE id = ? AND shipmentId = ?").get(req.params.docId, req.params.id);
  if (!existing) {
    res.status(404).json({ message: "Document not found" });
    return;
  }
  const parsed = z7.object({ isCustomerVisible: z7.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: "Invalid visibility flag" });
    return;
  }
  db.prepare(`UPDATE shipment_documents SET isCustomerVisible = ? WHERE id = ?`).run(parsed.data.isCustomerVisible ? 1 : 0, req.params.docId);
  const updated = db.prepare("SELECT * FROM shipment_documents WHERE id = ?").get(req.params.docId);
  void mirrorRowToSupabase("shipment_documents", updated);
  res.json(updated);
});
router7.post(
  "/shipments/:id/deliver",
  authenticate,
  authorize("SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "TRANSPORTER_ADMIN", "DRIVER"),
  async (req, res) => {
    if (!canUserAccessShipment(req.user, req.params.id)) {
      res.status(403).json({ message: "Access denied" });
      return;
    }
    const parsed = z7.object({
      shipmentLegId: z7.string().optional().nullable(),
      recipientName: z7.string().trim().min(2).max(120),
      recipientPhone: z7.string().trim().max(40).optional().nullable(),
      recipientIdNumber: z7.string().trim().max(60).optional().nullable(),
      deliveryLocation: z7.string().trim().max(160).optional().nullable(),
      deliveredAt: z7.string().optional().nullable(),
      signatureDataUrl: z7.string().max(5e5).optional().nullable(),
      photoDocumentId: z7.string().optional().nullable(),
      conditionNotes: z7.string().trim().max(600).optional().nullable(),
      latitude: z7.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z7.coerce.number().min(-180).max(180).optional().nullable(),
      markFinalDelivery: z7.boolean().optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: "Recipient name is required for delivery confirmation.", errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const shp = db.prepare("SELECT trackingNumber, customerId, status, destCity FROM shipments WHERE id = ?").get(req.params.id);
    if (!shp) {
      res.status(404).json({ message: "Shipment not found" });
      return;
    }
    if (d.shipmentLegId) {
      if (!db.prepare("SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?").get(d.shipmentLegId, req.params.id)) {
        res.status(404).json({ message: "Transport leg not found for this shipment" });
        return;
      }
      if (["DRIVER", "TRANSPORTER_ADMIN"].includes(req.user.role) && !canUserAccessLeg(req.user, d.shipmentLegId)) {
        res.status(403).json({ message: "You are not authorized to confirm delivery for this transport leg." });
        return;
      }
    } else if (["DRIVER", "TRANSPORTER_ADMIN"].includes(req.user.role)) {
      const legs = db.prepare("SELECT id FROM shipment_legs WHERE shipmentId = ?").all(req.params.id);
      if (legs.length > 1 || legs.length === 1 && !canUserAccessLeg(req.user, legs[0].id)) {
        res.status(403).json({ message: "Specify your assigned transport leg to record delivery confirmation." });
        return;
      }
    }
    if (d.photoDocumentId && !db.prepare("SELECT id FROM shipment_documents WHERE id = ? AND shipmentId = ?").get(d.photoDocumentId, req.params.id)) {
      res.status(422).json({ message: "Referenced POD photo document does not belong to this shipment." });
      return;
    }
    let signatureStoragePath = null;
    const sigMatch = d.signatureDataUrl?.match(/^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=]+)$/i);
    if (d.signatureDataUrl && !sigMatch) {
      res.status(422).json({ message: "Signature must be a valid PNG, JPEG, or WebP image." });
      return;
    }
    const id = newId();
    if (sigMatch) {
      const mime = sigMatch[1].toLowerCase();
      const ext = mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png";
      const sigBuf = Buffer.from(sigMatch[2], "base64");
      const uploadPath = `pod/${req.params.id}/sig-${id}.${ext}`;
      const uploaded = await uploadToSupabaseBucket({
        bucket: SUPABASE_BUCKETS.podDeliveries,
        storagePath: uploadPath,
        fileBuffer: sigBuf,
        contentType: mime
      });
      if (uploaded.uploaded) {
        signatureStoragePath = uploadPath;
      }
    }
    const nowIso = d.deliveredAt ? new Date(d.deliveredAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
    const deliveryLoc = d.deliveryLocation || shp.destCity || "Final Delivery Point";
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO delivery_confirmations (
          id, shipmentId, shipmentLegId, recipientName, recipientPhone, recipientIdNumber, deliveryLocation,
          signatureDataUrl, signatureStoragePath, photoDocumentId, conditionNotes, latitude, longitude, confirmedById, deliveredAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        req.params.id,
        d.shipmentLegId || null,
        d.recipientName,
        d.recipientPhone || null,
        d.recipientIdNumber || null,
        deliveryLoc,
        d.signatureDataUrl || null,
        signatureStoragePath,
        d.photoDocumentId || null,
        d.conditionNotes || null,
        d.latitude ?? null,
        d.longitude ?? null,
        req.user.id,
        nowIso
      );
      if (d.shipmentLegId) {
        db.prepare(`
          UPDATE shipment_legs
          SET status = 'COMPLETED', actualArrival = COALESCE(actualArrival, ?), gpsSharingConsent = 0, updatedAt = datetime('now')
          WHERE id = ?
        `).run(nowIso, d.shipmentLegId);
        db.prepare(`
          UPDATE transporter_assignments
          SET status = 'COMPLETED', completedAt = COALESCE(completedAt, ?), updatedAt = datetime('now')
          WHERE shipmentLegId = ? AND status != 'CANCELLED'
        `).run(nowIso, d.shipmentLegId);
      } else {
        const legCountRow = db.prepare("SELECT COUNT(*) as c FROM shipment_legs WHERE shipmentId = ?").get(req.params.id);
        if (legCountRow.c <= 1) {
          db.prepare(`
            UPDATE shipment_legs
            SET status = 'COMPLETED', actualArrival = COALESCE(actualArrival, ?), gpsSharingConsent = 0, updatedAt = datetime('now')
            WHERE shipmentId = ?
          `).run(nowIso, req.params.id);
        }
      }
      const derived = deriveOverallShipmentStatus(req.params.id);
      const shouldDeliver = Boolean(
        derived === "DELIVERED" || d.markFinalDelivery && ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS"].includes(req.user.role)
      );
      if (shouldDeliver) {
        db.prepare(`
          UPDATE shipments SET status = 'DELIVERED', actualDelivery = COALESCE(actualDelivery, ?), updatedAt = datetime('now') WHERE id = ?
        `).run(nowIso, req.params.id);
      } else if (derived) {
        db.prepare(`UPDATE shipments SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(derived, req.params.id);
      }
      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, shipmentLegId, previousStatus, status, location, latitude, longitude, notes, isPublic, recordedById, recordedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        newId(),
        req.params.id,
        d.shipmentLegId || null,
        shp.status,
        shouldDeliver ? "DELIVERED" : "DESTINATION_ARRIVAL",
        shouldDeliver ? deliveryLoc : "Leg Handover Point",
        d.latitude ?? null,
        d.longitude ?? null,
        `Signed & confirmed by ${d.recipientName}.${d.conditionNotes ? ` ${d.conditionNotes}` : ""}`,
        req.user.id,
        nowIso
      );
      return shouldDeliver;
    });
    const isFinalDelivered = tx();
    void mirrorRowToSupabase("delivery_confirmations", db.prepare("SELECT * FROM delivery_confirmations WHERE id = ?").get(id));
    void mirrorRowToSupabase("shipments", db.prepare("SELECT * FROM shipments WHERE id = ?").get(req.params.id));
    if (d.shipmentLegId) {
      void mirrorRowToSupabase("shipment_legs", db.prepare("SELECT * FROM shipment_legs WHERE id = ?").get(d.shipmentLegId));
    }
    dispatchNotification({
      eventType: isFinalDelivered ? "SUCCESSFUL_DELIVERY" : "DELIVERY_ARRIVAL",
      title: isFinalDelivered ? `Cargo Delivered: ${shp.trackingNumber}` : `Leg Handover Confirmed: ${shp.trackingNumber}`,
      message: `Received by ${d.recipientName} at ${deliveryLoc}. Digital POD recorded.`,
      entityType: "Shipment",
      entityId: req.params.id,
      customerId: shp.customerId,
      recipientRoles: ["SUPER_ADMIN", "MANAGEMENT", "OPERATIONS", "FINANCE"],
      requestedExternalChannels: ["EMAIL", "SMS"]
    });
    if (ioRef2) ioRef2.to(`shipment:${req.params.id}`).emit("shipment_updated", { shipmentId: req.params.id });
    logAudit({ userId: req.user.id, action: "DELIVERY_CONFIRMED", entity: "DeliveryConfirmation", entityId: id, ipAddress: getClientIp(req), metadata: { recipientName: d.recipientName, deliveryLocation: deliveryLoc, isFinalDelivered } });
    res.status(201).json({ confirmation: db.prepare("SELECT * FROM delivery_confirmations WHERE id = ?").get(id), isFinalDelivered });
  }
);
router7.get("/shipments/:id/deliveries/:podId/signature", authenticate, async (req, res) => {
  if (!canUserAccessShipment(req.user, req.params.id)) {
    res.status(403).json({ message: "Access denied" });
    return;
  }
  const pod = db.prepare("SELECT id, signatureStoragePath, signatureDataUrl FROM delivery_confirmations WHERE id = ? AND shipmentId = ?").get(req.params.podId, req.params.id);
  if (!pod) {
    res.status(404).json({ message: "Delivery confirmation not found" });
    return;
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (pod.signatureStoragePath) {
    const cloudBuf = await downloadFromSupabaseBucket(SUPABASE_BUCKETS.podDeliveries, pod.signatureStoragePath);
    if (cloudBuf) {
      const ext = path4.extname(pod.signatureStoragePath).toLowerCase();
      const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
      res.setHeader("Content-Type", mime);
      res.setHeader("Content-Disposition", `inline; filename="pod-${pod.id}${ext || ".png"}"`);
      res.send(cloudBuf);
      return;
    }
  }
  if (pod.signatureDataUrl) {
    const match = pod.signatureDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=]+)$/i);
    if (match) {
      const mime = match[1].toLowerCase();
      const ext = mime === "image/jpeg" ? ".jpg" : mime === "image/webp" ? ".webp" : ".png";
      res.setHeader("Content-Type", mime);
      res.setHeader("Content-Disposition", `inline; filename="pod-${pod.id}${ext}"`);
      res.send(Buffer.from(match[2], "base64"));
      return;
    }
  }
  res.status(404).json({ message: "Delivery signature not recorded for this confirmation" });
});
var shipments_default = router7;

// server.ts
function extractCookieToken(cookieHeader) {
  if (!cookieHeader) return void 0;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === "bcl_token") {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return void 0;
}
async function createApp(options = {}) {
  initializeDatabase();
  const hydration = await hydrateSqliteFromSupabase(db);
  if (!hydration.ok) {
    console.error("[supabase] Startup restore was incomplete:", hydration.errors);
  }
  const retiredDemoUsers = db.prepare(`
    UPDATE users
    SET isActive = 0, tokenVersion = tokenVersion + 1, updatedAt = datetime('now')
    WHERE password LIKE '!workspace-%' AND isActive = 1
  `).run();
  if (retiredDemoUsers.changes > 0) {
    if (hydration.ok) {
      await syncAllSqliteToSupabase(db);
    } else {
      console.warn("[auth] Demo users were retired locally; Supabase sync skipped because startup restore was incomplete.");
    }
    console.info(`[auth] Retired ${retiredDemoUsers.changes} legacy demo account(s).`);
  }
  if (config.providers.supabaseStorageConfigured) {
    void ensureSupabaseBuckets();
  }
  const app = express();
  app.set("trust proxy", 1);
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    destroyUpgrade: false,
    cors: {
      origin: config.isProduction && config.allowedOrigin ? config.allowedOrigin : true,
      credentials: true
    }
  });
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token || (typeof socket.handshake.headers.authorization === "string" && socket.handshake.headers.authorization.startsWith("Bearer ") ? socket.handshake.headers.authorization.slice(7).trim() : void 0) || extractCookieToken(socket.handshake.headers.cookie);
      if (!token) {
        next(new Error("Authentication required"));
        return;
      }
      const decoded = verifyToken(token);
      const user = db.prepare(
        `SELECT id, name, email, role, customerId, transporterId, driverId, clearingAgentId, isActive, tokenVersion
           FROM users WHERE id = ?`
      ).get(decoded.sub);
      if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
        next(new Error("Invalid session"));
        return;
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error("Invalid authentication token"));
    }
  });
  io.on("connection", (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.id}`);
    socket.on("join_shipment", (shipmentId) => {
      if (typeof shipmentId === "string" && canUserAccessShipment(user, shipmentId)) {
        socket.join(`shipment:${shipmentId}`);
      }
    });
    socket.on("leave_shipment", (shipmentId) => {
      if (typeof shipmentId === "string") {
        socket.leave(`shipment:${shipmentId}`);
      }
    });
  });
  bindShipmentsSocket(io);
  bindNotificationSocket(io);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(express.json({ limit: "4mb" }));
  app.use(express.urlencoded({ extended: true, limit: "4mb" }));
  app.use("/api", apiLimiter);
  app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      next();
      return;
    }
    const hasAuthHeader = typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ");
    const hasCookieToken = Boolean(extractCookieToken(req.headers.cookie));
    if (hasCookieToken && !hasAuthHeader) {
      const sourceOrigin = typeof req.headers.origin === "string" ? req.headers.origin : typeof req.headers.referer === "string" ? (() => {
        try {
          return new URL(req.headers.referer).origin;
        } catch {
          return "";
        }
      })() : "";
      if (sourceOrigin) {
        const expectedHost = ((typeof req.headers["x-forwarded-host"] === "string" ? req.headers["x-forwarded-host"].split(",")[0].trim() : "") || req.headers.host || "").toLowerCase();
        let originHost = "";
        try {
          originHost = new URL(sourceOrigin).host.toLowerCase();
        } catch {
          originHost = "";
        }
        const allowedConfiguredOrigin = config.allowedOrigin ? (() => {
          try {
            return new URL(config.allowedOrigin).origin.toLowerCase();
          } catch {
            return config.allowedOrigin.toLowerCase();
          }
        })() : "";
        if (originHost && expectedHost && originHost !== expectedHost && sourceOrigin.toLowerCase() !== allowedConfiguredOrigin) {
          res.status(403).json({ message: "Cross-origin request blocked by CSRF policy." });
          return;
        }
      }
    }
    next();
  });
  app.use("/api", (req, res, next) => {
    if (!config.providers.supabaseDatabaseConfigured || ["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      next();
      return;
    }
    const sendJson = res.json.bind(res);
    let persisted = false;
    res.json = ((body) => {
      if (persisted || res.statusCode >= 400) {
        return sendJson(body);
      }
      persisted = true;
      void syncAllSqliteToSupabase(db).then((report) => {
        if (!report.ok) {
          console.error("[cloud-db] Mutation persistence incomplete:", report.errors);
        }
      }).catch((error) => {
        console.error("[cloud-db] Mutation persistence failed:", error);
      }).finally(() => sendJson(body));
      return res;
    });
    next();
  });
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "Bainz Cargo & Logistics Ltd \u2014 Freight Forwarding Platform API",
      model: "OUTSOURCED_FREIGHT_FORWARDER",
      timezone: config.defaultTimezone,
      currency: config.defaultCurrency
    });
  });
  app.get("/api/public/maps-config", (_req, res) => {
    const googleMapsApiKey = (process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "").trim();
    res.json({ googleMapsApiKey });
  });
  app.get("/api/public/supabase-config", async (_req, res) => {
    res.json(await getSupabasePublicConfig());
  });
  app.use("/api/auth", auth_default);
  app.use("/api", settings_default);
  app.use("/api", network_default);
  app.use("/api/procurement", procurement_default);
  app.use("/api/customs", customs_default);
  app.use("/api/finance", finance_default);
  app.use("/api", shipments_default);
  app.use("/api/*", (_req, res) => {
    res.status(404).json({ message: "API route not found" });
  });
  app.use((err, _req, res, _next) => {
    if (err instanceof multer4.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ message: "Uploaded file exceeds the maximum allowed size limit." });
        return;
      }
      res.status(400).json({ message: `File upload error: ${err.message}` });
      return;
    }
    if (err instanceof SyntaxError && err.status === 400) {
      res.status(400).json({ message: "Malformed JSON request body." });
      return;
    }
    console.error("Unhandled server error:", err);
    res.status(500).json({ message: config.isProduction ? "Internal server error" : err.message });
  });
  if (options.attachVite !== false) {
    const distDir = path5.resolve(process.cwd(), "dist");
    if (!config.isProduction) {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          ws: {
            server,
            path: "/vite-hmr"
          }
        },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else if (fs8.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path5.join(distDir, "index.html"));
      });
    }
  }
  return { app, server, io };
}
async function startServer() {
  const { app, server, io } = await createApp({ attachVite: true });
  server.listen(config.port, "0.0.0.0", () => {
    console.log(`Bainz Cargo & Logistics Ltd Freight Forwarding Platform running on http://0.0.0.0:${config.port}`);
  });
  return { app, server, io };
}
var isDirectEntry = typeof process.argv[1] === "string" && path5.resolve(process.argv[1]) === path5.resolve(fileURLToPath(import.meta.url));
if (isDirectEntry) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  createApp,
  startServer
};
