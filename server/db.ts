import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import { config, SQLITE_DB_PATH } from './config.ts';

const TARGET_SCHEMA_VERSION = '2.0.0-freight-forwarding';

function openCleanDatabase(): Database.Database {
  let conn = new Database(SQLITE_DB_PATH);
  conn.pragma('journal_mode = WAL');
  conn.pragma('foreign_keys = ON');

  // If an older v1 trucking-model DB exists in local dev without our v2 freight-forwarding schema,
  // archive it safely and initialize the v2 schema cleanly so no stale columns conflict.
  const hasMeta = conn
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_meta'")
    .get();
  let version: string | null = null;
  if (hasMeta) {
    const row = conn.prepare("SELECT value FROM schema_meta WHERE key = 'version'").get() as
      | { value: string }
      | undefined;
    version = row?.value ?? null;
  }

  const hasTables = conn
    .prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .get() as { c: number };

  if (hasTables.c > 0 && version !== TARGET_SCHEMA_VERSION) {
    conn.close();
    const backupPath = `${SQLITE_DB_PATH}.v1.bak`;
    try {
      if (fs.existsSync(SQLITE_DB_PATH)) {
        fs.copyFileSync(SQLITE_DB_PATH, backupPath);
        fs.unlinkSync(SQLITE_DB_PATH);
      }
      for (const suffix of ['-wal', '-shm']) {
        if (fs.existsSync(`${SQLITE_DB_PATH}${suffix}`)) {
          fs.unlinkSync(`${SQLITE_DB_PATH}${suffix}`);
        }
      }
    } catch {
      // ignore cleanup error
    }
    conn = new Database(SQLITE_DB_PATH);
    conn.pragma('journal_mode = WAL');
    conn.pragma('foreign_keys = ON');
  }

  return conn;
}

export const db = openCleanDatabase();

export function newId(): string {
  return crypto.randomUUID();
}

export function generateNextCustomerCode(): string {
  const existing = db
    .prepare("SELECT customerCode FROM customers WHERE customerCode LIKE 'BCL-CUS-%'")
    .all() as Array<{ customerCode: string }>;
  let maxSeq = 0;
  for (const row of existing) {
    const num = Number(row.customerCode.replace('BCL-CUS-', ''));
    if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
  }
  const checkStmt = db.prepare('SELECT id FROM customers WHERE customerCode = ?');
  let seq = maxSeq + 1;
  while (checkStmt.get(`BCL-CUS-${String(seq).padStart(4, '0')}`)) {
    seq += 1;
  }
  return `BCL-CUS-${String(seq).padStart(4, '0')}`;
}

export function initializeDatabase(): void {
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

  const ensureColumn = (table: string, column: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };
  ensureColumn('users', 'supabaseUserId', 'TEXT');
  ensureColumn('users', 'avatarUrl', 'TEXT');
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_supabase_uid ON users(supabaseUserId) WHERE supabaseUserId IS NOT NULL`);
  ensureColumn('transporter_documents', 'storageBucket', `TEXT DEFAULT 'transporter-documents'`);
  ensureColumn('transporter_documents', 'storagePath', 'TEXT');
  ensureColumn('shipment_documents', 'storageBucket', `TEXT DEFAULT 'shipment-documents'`);
  ensureColumn('shipment_documents', 'storagePath', 'TEXT');
  ensureColumn('delivery_confirmations', 'signatureStoragePath', 'TEXT');
  ensureColumn('delivery_confirmations', 'deliveryLocation', 'TEXT');
  ensureColumn('customers', 'customerCode', 'TEXT');
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_code ON customers(customerCode) WHERE customerCode IS NOT NULL`);
  ensureColumn('shipments', 'packagingInfo', 'TEXT');
  ensureColumn('shipments', 'specialInstructions', 'TEXT');
  ensureColumn('shipments', 'additionalCharges', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('shipments', 'transporterId', 'TEXT');
  ensureColumn('shipments', 'driverId', 'TEXT');
  ensureColumn('shipments', 'vehicleReg', 'TEXT');
  ensureColumn('tracking_events', 'previousStatus', 'TEXT');
  ensureColumn('drivers', 'vehicleId', 'TEXT');

  // Backfill unique customerCode for any legacy rows lacking a code
  const customersWithoutCode = db
    .prepare(`SELECT id FROM customers WHERE customerCode IS NULL OR customerCode = '' ORDER BY createdAt ASC`)
    .all() as Array<{ id: string }>;
  if (customersWithoutCode.length > 0) {
    const existingCount = (
      db.prepare(`SELECT COUNT(*) as c FROM customers WHERE customerCode IS NOT NULL AND customerCode != ''`).get() as {
        c: number;
      }
    ).c;
    const updCode = db.prepare('UPDATE customers SET customerCode = ? WHERE id = ?');
    customersWithoutCode.forEach((row, idx) => {
      const seq = existingCount + idx + 1;
      updCode.run(`BCL-CUS-${String(seq).padStart(4, '0')}`, row.id);
    });
  }

  db.prepare(`INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('version', ?)`).run(TARGET_SCHEMA_VERSION);

  // Seed default CompanySettings WITHOUT fabricating legal/TIN/address/phone/email details
  const hasSettings = db.prepare('SELECT id FROM company_settings WHERE id = ?').get('default');
  if (!hasSettings) {
    db.prepare(`
      INSERT INTO company_settings (
        id, companyName, defaultCurrency, timezone, dateFormat, defaultVatRate, invoicePrefix, nextInvoiceSeq, trackingPrefix
      ) VALUES ('default', 'Bainz Cargo & Logistics Ltd', 'UGX', 'Africa/Kampala', 'DD/MM/YYYY', 18, 'BCL-INV', 1001, 'BCL')
    `).run();
  }

  // Seed 8 Roles
  const roleSeeds: Array<[string, string, string, string[]]> = [
    ['SUPER_ADMIN', 'Super Administrator', 'Full platform control including system configuration, users, approvals, and security audit.', ['*']],
    ['MANAGEMENT', 'Management', 'Operations & financial oversight, transporter bid approvals, compliance verification, and executive analytics.', ['dashboard', 'shipments', 'rfq:approve', 'transporters:verify', 'customs', 'finance:read', 'finance:approve', 'reports', 'customers']],
    ['OPERATIONS', 'Operations Staff', 'Cargo bookings, multi-leg coordination, RFQ procurement, customs documentation, dispatch, and tracking.', ['dashboard', 'shipments', 'rfq:create', 'transporters:manage', 'customs', 'tracking', 'customers', 'support']],
    ['FINANCE', 'Finance Staff', 'Customer invoicing, payment reconciliation, transporter payables, settlements, expenses, and financial reporting.', ['dashboard', 'finance:full', 'shipments:read', 'customers:read', 'transporters:read', 'reports']],
    ['CLEARING_AGENT', 'Clearing Agent', 'Assigned customs clearance cases, declarations, duties/taxes recording, and clearance document uploads.', ['customs:assigned', 'documents:customs', 'tracking:customs']],
    ['TRANSPORTER_ADMIN', 'Transporter Admin', 'Company-scoped RFQ bidding, compliance documents, awarded assignments, own vehicles/drivers, and supplier invoices.', ['portal:transporter']],
    ['DRIVER', 'Driver', 'Mobile trip portal for own assigned legs, milestone updates, consent-based GPS sharing, incidents, photos, and POD signature.', ['portal:driver']],
    ['CUSTOMER', 'Customer', 'Self-service customer portal for own quotation requests, bookings, tracking, authorized documents, invoices, receipts, and support.', ['portal:customer']],
  ];

  const insertRole = db.prepare(`INSERT OR IGNORE INTO roles (code, name, description, permissionsJson) VALUES (?, ?, ?, ?)`);
  for (const [code, name, desc, perms] of roleSeeds) {
    insertRole.run(code, name, desc, JSON.stringify(perms));
  }

  seedReferenceCatalogs();
  ensureWorkspacePersonas();
}

function ensureWorkspacePersonas(): void {
  if (!config.allowDemoWorkspaces) return;
  // Ensure one clean internal Operations HQ workspace exists in preview/demo mode without fabricating mock companies or staff details
  const internalLockHash = `!workspace-${crypto.randomBytes(24).toString('hex')}`;
  db.prepare(`
    INSERT OR IGNORE INTO users (
      id, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion
    ) VALUES (?, ?, ?, ?, 'SUPER_ADMIN', NULL, 1, 0, 0)
  `).run('ws-ops-hq', 'Bainz Operations HQ', 'operations@bainz.local', internalLockHash);
}

function seedReferenceCatalogs(): void {
  const existingRoutes = (db.prepare('SELECT COUNT(*) as c FROM routes').get() as { c: number }).c;
  if (existingRoutes === 0) {
    const insertRoute = db.prepare(`
      INSERT INTO routes (id, name, originCity, originCountry, originPortAirport, transitCountries, borderPosts, destCity, destCountry, destPortAirport, defaultMode, distanceKm, estimatedDays, isCrossBorder)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const routeData = [
      ['rt-cn-mba-kla', 'China (Guangzhou) → Mombasa → Kampala', 'Guangzhou', 'China', 'Nansha Port, Guangzhou', 'Kenya', 'Mombasa Port / Malaba OSBP', 'Kampala', 'Uganda', 'Kampala ICD (Mukono)', 'MULTIMODAL', 9600, 32, 1],
      ['rt-dxb-ebb-kla', 'Dubai → Entebbe → Kampala (Airfreight)', 'Dubai', 'UAE', 'Dubai International Airport (DXB)', '', 'Entebbe Customs Cargo Centre', 'Kampala', 'Uganda', 'Entebbe International Airport (EBB)', 'AIR', 3750, 3, 1],
      ['rt-mba-kla', 'Mombasa → Kampala (Northern Corridor)', 'Mombasa', 'Kenya', 'Port of Mombasa (Kilindini)', 'Kenya', 'Malaba OSBP / Busia', 'Kampala', 'Uganda', 'Kampala Warehouse', 'ROAD', 1150, 4, 1],
      ['rt-nbo-kla', 'Nairobi → Kampala', 'Nairobi', 'Kenya', 'Nairobi ICD', '', 'Malaba / Busia', 'Kampala', 'Uganda', 'Kampala', 'ROAD', 660, 2, 1],
      ['rt-kla-kgl', 'Kampala → Kigali', 'Kampala', 'Uganda', '', '', 'Katuna / Mirama Hills', 'Kigali', 'Rwanda', 'Kigali Logistics Platform', 'ROAD', 510, 2, 1],
      ['rt-kla-jba', 'Kampala → Juba', 'Kampala', 'Uganda', '', '', 'Elegu / Nimule', 'Juba', 'South Sudan', 'Juba Depot', 'ROAD', 640, 3, 1],
      ['rt-dar-kla', 'Dar es Salaam → Kampala (Central Corridor)', 'Dar es Salaam', 'Tanzania', 'Port of Dar es Salaam', 'Tanzania', 'Mutukula Border Post', 'Kampala', 'Uganda', 'Kampala', 'ROAD', 1480, 5, 1],
    ];
    for (const r of routeData) insertRoute.run(...r);
  }

  const existingGoods = (db.prepare('SELECT COUNT(*) as c FROM goods_types').get() as { c: number }).c;
  if (existingGoods === 0) {
    const insertGoods = db.prepare(`INSERT INTO goods_types (id, name, description, isHazardous, isPerishable) VALUES (?, ?, ?, ?, ?)`);
    for (const g of [
      ['gt-gen', 'General Commercial Merchandise', 'Containerized and palletized wholesale & retail goods', 0, 0],
      ['gt-mach', 'Industrial & Construction Machinery', 'Generators, spare parts, solar kits, and engineering equipment', 0, 0],
      ['gt-elec', 'Electronics & Telecom Hardware', 'IT hardware, inverters, and communications equipment', 0, 0],
      ['gt-agro', 'Agricultural Produce & Coffee', 'Export-grade bagged coffee, cocoa, grains, and tea', 0, 1],
      ['gt-pharma', 'Medical & Pharmaceutical Supplies', 'Temperature-monitored hospital consumables and diagnostics', 0, 1],
    ]) {
      insertGoods.run(...g);
    }
  }
}
