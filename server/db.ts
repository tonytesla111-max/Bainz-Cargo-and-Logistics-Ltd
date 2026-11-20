import Database from 'better-sqlite3';
import crypto from 'crypto';
import { SQLITE_DB_PATH } from './config.ts';

export const db = new Database(SQLITE_DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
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

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      tin TEXT,
      registrationNo TEXT,
      address TEXT,
      city TEXT,
      district TEXT,
      country TEXT NOT NULL DEFAULT 'Uganda',
      phone TEXT,
      email TEXT,
      contactPerson TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'OPERATOR',
      phone TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      mustChangePassword INTEGER NOT NULL DEFAULT 0,
      tokenVersion INTEGER NOT NULL DEFAULT 0,
      failedLoginAttempts INTEGER NOT NULL DEFAULT 0,
      lockedUntil TEXT,
      companyId TEXT REFERENCES companies(id) ON DELETE SET NULL,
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

    CREATE TABLE IF NOT EXISTS routes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      originCity TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      destCity TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      borderPosts TEXT,
      distanceKm REAL,
      estimatedDays INTEGER,
      isCrossBorder INTEGER NOT NULL DEFAULT 0,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS freight_rates (
      id TEXT PRIMARY KEY,
      routeId TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
      vehicleType TEXT NOT NULL,
      pricingModel TEXT NOT NULL DEFAULT 'FLAT',
      rateAmount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      effectiveFrom TEXT NOT NULL DEFAULT (datetime('now')),
      effectiveTo TEXT,
      notes TEXT,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_quotations (
      id TEXT PRIMARY KEY,
      quoteNumber TEXT NOT NULL UNIQUE,
      customerCompanyId TEXT NOT NULL REFERENCES companies(id),
      routeId TEXT REFERENCES routes(id) ON DELETE SET NULL,
      originCity TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      destCity TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      cargoScope TEXT NOT NULL DEFAULT 'DOMESTIC',
      vehicleType TEXT NOT NULL,
      weightKg REAL,
      freightAmount REAL NOT NULL,
      customsHandling REAL NOT NULL DEFAULT 0,
      otherCharges REAL NOT NULL DEFAULT 0,
      vatRate REAL NOT NULL DEFAULT 0,
      vatAmount REAL NOT NULL DEFAULT 0,
      totalAmount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      status TEXT NOT NULL DEFAULT 'DRAFT',
      validUntil TEXT,
      notes TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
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
      companyId TEXT REFERENCES companies(id) ON DELETE SET NULL,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      licenseNo TEXT NOT NULL UNIQUE,
      licenseClass TEXT,
      licenseExpiry TEXT,
      nationalIdOrPassport TEXT,
      address TEXT,
      city TEXT,
      district TEXT,
      country TEXT NOT NULL DEFAULT 'Uganda',
      emergencyContact TEXT,
      rating REAL NOT NULL DEFAULT 5.0,
      totalTrips INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      companyId TEXT REFERENCES companies(id) ON DELETE SET NULL,
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rfqs (
      id TEXT PRIMARY KEY,
      rfqNumber TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      shipperCompanyId TEXT NOT NULL REFERENCES companies(id),
      originCity TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      destCity TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      routeId TEXT REFERENCES routes(id) ON DELETE SET NULL,
      goodsTypeId TEXT REFERENCES goods_types(id) ON DELETE SET NULL,
      weightKg REAL,
      quantity INTEGER NOT NULL DEFAULT 1,
      vehicleType TEXT NOT NULL,
      loadingDate TEXT NOT NULL,
      deliveryDate TEXT,
      basePrice REAL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      description TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      expiresAt TEXT,
      awardedQuoteId TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY,
      rfqId TEXT NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
      transporterId TEXT NOT NULL REFERENCES companies(id),
      submittedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      validUntil TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shipments (
      id TEXT PRIMARY KEY,
      shipmentNumber TEXT NOT NULL UNIQUE,
      trackingNumber TEXT NOT NULL UNIQUE,
      shipperCompanyId TEXT NOT NULL REFERENCES companies(id),
      consigneeName TEXT,
      consigneePhone TEXT,
      quoteId TEXT UNIQUE REFERENCES quotes(id) ON DELETE SET NULL,
      customerQuotationId TEXT REFERENCES customer_quotations(id) ON DELETE SET NULL,
      routeId TEXT REFERENCES routes(id) ON DELETE SET NULL,
      vehicleId TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      driverId TEXT REFERENCES drivers(id) ON DELETE SET NULL,
      goodsTypeId TEXT REFERENCES goods_types(id) ON DELETE SET NULL,
      cargoScope TEXT NOT NULL DEFAULT 'DOMESTIC',
      originCity TEXT NOT NULL,
      originCountry TEXT NOT NULL DEFAULT 'Uganda',
      destCity TEXT NOT NULL,
      destCountry TEXT NOT NULL DEFAULT 'Uganda',
      borderPost TEXT,
      customsStatus TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
      customsReference TEXT,
      waybillNo TEXT,
      weightKg REAL,
      weightUnit TEXT NOT NULL DEFAULT 'kg',
      quantity INTEGER NOT NULL DEFAULT 1,
      freightAmount REAL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      loadingDate TEXT NOT NULL,
      expectedDelivery TEXT,
      actualDelivery TEXT,
      status TEXT NOT NULL DEFAULT 'BOOKING_RECEIVED',
      notes TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tracking_events (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      location TEXT NOT NULL,
      city TEXT,
      country TEXT,
      latitude REAL,
      longitude REAL,
      notes TEXT,
      isPublic INTEGER NOT NULL DEFAULT 1,
      recordedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      recordedAt TEXT NOT NULL DEFAULT (datetime('now')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shipment_documents (
      id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      docType TEXT NOT NULL,
      title TEXT NOT NULL,
      fileName TEXT NOT NULL,
      originalName TEXT NOT NULL,
      mimeType TEXT NOT NULL,
      sizeBytes INTEGER NOT NULL,
      signedBy TEXT,
      receivedAt TEXT,
      notes TEXT,
      uploadedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gps_devices (
      id TEXT PRIMARY KEY,
      deviceImei TEXT NOT NULL UNIQUE,
      provider TEXT NOT NULL DEFAULT 'GENERIC_WEBHOOK',
      label TEXT,
      vehicleId TEXT UNIQUE REFERENCES vehicles(id) ON DELETE SET NULL,
      isActive INTEGER NOT NULL DEFAULT 1,
      lastPingAt TEXT,
      lastLat REAL,
      lastLng REAL,
      lastSpeedKmh REAL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gps_telemetry (
      id TEXT PRIMARY KEY,
      deviceId TEXT NOT NULL REFERENCES gps_devices(id) ON DELETE CASCADE,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      speedKmh REAL,
      heading REAL,
      recordedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoiceNumber TEXT NOT NULL UNIQUE,
      shipmentId TEXT NOT NULL REFERENCES shipments(id),
      companyId TEXT NOT NULL REFERENCES companies(id),
      freightAmount REAL NOT NULL,
      otherCharges REAL NOT NULL DEFAULT 0,
      vatRate REAL NOT NULL DEFAULT 0,
      vatAmount REAL NOT NULL DEFAULT 0,
      totalAmount REAL NOT NULL,
      paidAmount REAL NOT NULL DEFAULT 0,
      balanceDue REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      status TEXT NOT NULL DEFAULT 'ISSUED',
      invoiceDate TEXT NOT NULL,
      dueDate TEXT,
      paidDate TEXT,
      notes TEXT,
      createdById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoiceId TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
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

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      shipmentId TEXT REFERENCES shipments(id) ON DELETE SET NULL,
      vehicleId TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      transporterCompanyId TEXT REFERENCES companies(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'UGX',
      paymentMethod TEXT NOT NULL DEFAULT 'CASH',
      referenceNumber TEXT,
      expenseDate TEXT NOT NULL,
      description TEXT NOT NULL,
      recordedById TEXT REFERENCES users(id) ON DELETE SET NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      userId TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entityId TEXT,
      ipAddress TEXT,
      metadata TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status, createdAt);
    CREATE INDEX IF NOT EXISTS idx_shipments_shipper ON shipments(shipperCompanyId);
    CREATE INDEX IF NOT EXISTS idx_tracking_shipment ON tracking_events(shipmentId, recordedAt);
    CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status, dueDate);
    CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoiceId, paymentDate);
    CREATE INDEX IF NOT EXISTS idx_expenses_shipment ON expenses(shipmentId, category);
    CREATE INDEX IF NOT EXISTS idx_activity_entity ON activity_logs(entity, entityId, createdAt);
    CREATE INDEX IF NOT EXISTS idx_gps_telemetry_device ON gps_telemetry(deviceId, recordedAt);
  `);

  seedInitialReferenceData();
}

function seedInitialReferenceData(): void {
  // Always ensure default company_settings row exists with ZERO fabricated legal/tax/contact info
  db.prepare(`
    INSERT OR IGNORE INTO company_settings (id, companyName, defaultCurrency, timezone, dateFormat, defaultVatRate, invoicePrefix, nextInvoiceSeq, trackingPrefix)
    VALUES ('default', 'Bainz Cargo & Logistics Ltd', 'UGX', 'Africa/Kampala', 'DD/MM/YYYY', 18, 'BCL-INV', 1004, 'BCL')
  `).run();

  const existingRoutes = db.prepare('SELECT COUNT(*) as count FROM routes').get() as { count: number };
  if (existingRoutes.count > 0) return;

  const insertGoods = db.prepare(`
    INSERT OR IGNORE INTO goods_types (id, name, description, isHazardous, isPerishable)
    VALUES (?, ?, ?, ?, ?)
  `);
  const goodsList = [
    ['gt-general', 'General Cargo', 'Palletised and boxed commercial merchandise', 0, 0],
    ['gt-agro', 'Agricultural Produce', 'Coffee, grains, sesame, and bulk agro commodities', 0, 1],
    ['gt-fmcg', 'FMCG & Beverages', 'Packaged consumer goods and retail distribution', 0, 0],
    ['gt-construction', 'Construction & Steel', 'Cement, steel bars, roofing sheets, and heavy hardware', 0, 0],
    ['gt-pharma', 'Medical & Pharmaceuticals', 'Temperature-controlled medical supplies', 0, 1],
    ['gt-machinery', 'Industrial Machinery', 'Plant equipment, generators, and spare parts', 0, 0],
    ['gt-fuel', 'Fuel & Industrial Chemicals', 'Regulated bulk liquid and hazardous materials', 1, 0],
    ['gt-electronics', 'Electronics & Telecom', 'High-value IT and telecommunications hardware', 0, 0],
  ];
  for (const g of goodsList) insertGoods.run(...g);

  const insertRoute = db.prepare(`
    INSERT OR IGNORE INTO routes (id, name, originCity, originCountry, destCity, destCountry, borderPosts, distanceKm, estimatedDays, isCrossBorder)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const routes = [
    ['rt-mba-kla', 'Mombasa → Kampala (Northern Corridor)', 'Mombasa', 'Kenya', 'Kampala', 'Uganda', 'Malaba / Busia', 1140, 4, 1],
    ['rt-kla-nbo', 'Kampala → Nairobi', 'Kampala', 'Uganda', 'Nairobi', 'Kenya', 'Malaba', 660, 2, 1],
    ['rt-kla-kgl', 'Kampala → Kigali', 'Kampala', 'Uganda', 'Kigali', 'Rwanda', 'Katuna / Mirama Hills', 510, 2, 1],
    ['rt-kla-jba', 'Kampala → Juba', 'Kampala', 'Uganda', 'Juba', 'South Sudan', 'Elegu / Nimule', 645, 3, 1],
    ['rt-dar-kla', 'Dar es Salaam → Kampala (Central Corridor)', 'Dar es Salaam', 'Tanzania', 'Kampala', 'Uganda', 'Mutukula', 1620, 5, 1],
    ['rt-ebb-kla', 'Entebbe Airport → Kampala Warehouse', 'Entebbe', 'Uganda', 'Kampala', 'Uganda', null, 45, 1, 0],
    ['rt-kla-mba-ug', 'Kampala → Mbarara', 'Kampala', 'Uganda', 'Mbarara', 'Uganda', null, 270, 1, 0],
    ['rt-kla-jnj', 'Kampala → Jinja Industrial Hub', 'Kampala', 'Uganda', 'Jinja', 'Uganda', null, 82, 1, 0],
    ['rt-kla-glu', 'Kampala → Gulu', 'Kampala', 'Uganda', 'Gulu', 'Uganda', null, 335, 1, 0],
  ];
  for (const r of routes) insertRoute.run(...r);

  const insertRate = db.prepare(`
    INSERT OR IGNORE INTO freight_rates (id, routeId, vehicleType, pricingModel, rateAmount, currency, notes)
    VALUES (?, ?, ?, ?, ?, 'UGX', ?)
  `);
  const rates = [
    ['fr-1', 'rt-mba-kla', 'CONTAINER', 'FLAT', 12800000, '40ft Container Northern Corridor standard rate'],
    ['fr-2', 'rt-kla-nbo', 'TRAILER', 'FLAT', 7400000, '28T Trailer cross-border freight'],
    ['fr-3', 'rt-kla-kgl', 'TRUCK', 'FLAT', 5200000, '15T Cargo truck via Katuna'],
    ['fr-4', 'rt-kla-jba', 'TRAILER', 'FLAT', 9800000, 'Cross-border freight via Elegu/Nimule'],
    ['fr-5', 'rt-dar-kla', 'CONTAINER', 'FLAT', 15500000, 'Central corridor container haulage'],
    ['fr-6', 'rt-ebb-kla', 'BOX_BODY', 'FLAT', 480000, 'Airport air-cargo shuttle to Kampala'],
    ['fr-7', 'rt-kla-mba-ug', 'TRUCK', 'PER_KM', 6500, 'Domestic western corridor rate per km'],
  ];
  for (const fr of rates) insertRate.run(...fr);

  // Sample operational trading partners (clearly operational sample data, not Bainz's own legal details)
  const insertCompany = db.prepare(`
    INSERT OR IGNORE INTO companies (id, name, type, city, district, country, phone, contactPerson)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const companies = [
    ['co-bainz-ops', 'Bainz Fleet Division (Internal)', 'TRANSPORTER', 'Kampala', 'Kampala', 'Uganda', null, 'Fleet Operations'],
    ['co-ship-1', 'Nile Agro Exporters Ltd', 'SHIPPER', 'Kampala', 'Kampala', 'Uganda', '+256 772 000 101', 'Grace Namukasa'],
    ['co-ship-2', 'Victoria Hardware & Steel', 'SHIPPER', 'Jinja', 'Jinja', 'Uganda', '+256 752 000 202', 'David Okello'],
    ['co-ship-3', 'Rwenzori MedSupply Ltd', 'SHIPPER', 'Entebbe', 'Wakiso', 'Uganda', '+256 782 000 303', 'Sarah Kansiime'],
    ['co-trans-1', 'EastCorridor Hauliers Ltd', 'TRANSPORTER', 'Kampala', 'Wakiso', 'Uganda', '+256 701 000 404', 'Samuel Mugisha'],
    ['co-trans-2', 'Great Lakes Transit Carriers', 'TRANSPORTER', 'Mombasa', 'Mombasa', 'Kenya', '+254 711 000 505', 'Peter Mwangi'],
  ];
  for (const c of companies) insertCompany.run(...c);

  const insertVehicle = db.prepare(`
    INSERT OR IGNORE INTO vehicles (id, registrationNo, type, capacityTonnes, bodyType, make, model, year, insuranceExpiry, fitnessExpiry, comesaPermitExpiry, status, companyId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const vehicles = [
    ['veh-1', 'UBK 412T', 'CONTAINER', 30, '40ft Skeletal Trailer', 'Mercedes-Benz', 'Actros 2640', 2021, '2027-06-30', '2027-03-15', '2027-05-01', 'IN_TRANSIT', 'co-bainz-ops'],
    ['veh-2', 'UBL 805Q', 'TRUCK', 15, 'Covered Cargo Body', 'Isuzu', 'FVR 34', 2022, '2027-08-15', '2027-04-20', '2027-07-01', 'IN_TRANSIT', 'co-bainz-ops'],
    ['veh-3', 'UBM 219E', 'BOX_BODY', 7, 'Closed Van', 'Mitsubishi Fuso', 'Canter FE85', 2023, '2027-09-01', '2027-06-10', null, 'AVAILABLE', 'co-bainz-ops'],
    ['veh-4', 'UBJ 940D', 'TRAILER', 28, 'Flatbed Semi-Trailer', 'Scania', 'G460', 2020, '2027-02-28', '2027-01-31', '2027-03-01', 'IN_TRANSIT', 'co-trans-1'],
  ];
  for (const v of vehicles) insertVehicle.run(...v);

  const insertDriver = db.prepare(`
    INSERT OR IGNORE INTO drivers (id, name, phone, licenseNo, licenseClass, licenseExpiry, city, district, country, emergencyContact, totalTrips, status, companyId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const drivers = [
    ['drv-1', 'Moses Ssemakula', '+256 772 410 112', 'UG-DL-2019-44821', 'CH / CE', '2028-04-15', 'Kampala', 'Wakiso', 'Uganda', '+256 772 410 119', 48, 'ON_TRIP', 'co-bainz-ops'],
    ['drv-2', 'Robert Tumwine', '+256 782 520 334', 'UG-DL-2020-77103', 'CM / CH', '2027-11-20', 'Mbarara', 'Mbarara', 'Uganda', '+256 782 520 339', 31, 'ON_TRIP', 'co-bainz-ops'],
    ['drv-3', 'Joseph Ochieng', '+256 752 630 558', 'UG-DL-2021-91204', 'CM', '2028-08-10', 'Jinja', 'Jinja', 'Uganda', '+256 752 630 550', 22, 'AVAILABLE', 'co-bainz-ops'],
    ['drv-4', 'Hassan Kato', '+256 701 740 882', 'UG-DL-2018-30519', 'CE', '2027-09-30', 'Kampala', 'Kampala', 'Uganda', '+256 701 740 880', 64, 'ON_TRIP', 'co-trans-1'],
  ];
  for (const d of drivers) insertDriver.run(...d);

  // Sample GPS devices bound to vehicles
  const insertGps = db.prepare(`
    INSERT OR IGNORE INTO gps_devices (id, deviceImei, provider, label, vehicleId, lastPingAt, lastLat, lastLng, lastSpeedKmh)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertGps.run('gps-1', '358480081234561', 'TELTONIKA', 'Actros UBK 412T Tracker', 'veh-1', new Date().toISOString(), 0.6352, 34.1811, 62.5);
  insertGps.run('gps-2', '358480081234562', 'TELTONIKA', 'Isuzu UBL 805Q Tracker', 'veh-2', new Date().toISOString(), -0.6167, 30.6583, 58.0);
  insertGps.run('gps-3', '358480081234563', 'TRACCAR', 'Canter UBM 219E Tracker', 'veh-3', new Date().toISOString(), 0.3136, 32.5811, 0);
  insertGps.run('gps-4', '358480081234564', 'GENERIC_WEBHOOK', 'Scania UBJ 940D Tracker', 'veh-4', new Date().toISOString(), 2.7724, 32.2881, 54.0);

  // Sample Shipments across Uganda & East Africa with unique public tracking numbers
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const iso = (offsetDays: number) => new Date(now + offsetDays * day).toISOString();

  const insertShipment = db.prepare(`
    INSERT OR IGNORE INTO shipments (
      id, shipmentNumber, trackingNumber, shipperCompanyId, consigneeName, consigneePhone,
      routeId, vehicleId, driverId, goodsTypeId, cargoScope, originCity, originCountry,
      destCity, destCountry, borderPost, customsStatus, customsReference, waybillNo,
      weightKg, weightUnit, quantity, freightAmount, currency, loadingDate, expectedDelivery,
      actualDelivery, status, notes, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UGX', ?, ?, ?, ?, ?, ?)
  `);

  insertShipment.run(
    'shp-1', 'BCL-SHP-2026-001', 'BCL-26-KLA842', 'co-ship-1', 'Kampala Roasting House', '+256 772 900 111',
    'rt-mba-kla', 'veh-1', 'drv-1', 'gt-agro', 'CROSS_BORDER', 'Mombasa', 'Kenya',
    'Kampala', 'Uganda', 'Malaba', 'BORDER_PROCESSING', 'CBP-MLB-26041', 'WB-2026-0142',
    24500, 'tonnes', 420, 12800000, iso(-3), iso(1), null, 'CUSTOMS_PROCESSING',
    '40ft export-grade coffee processing equipment & packaging', iso(-3)
  );
  insertShipment.run(
    'shp-2', 'BCL-SHP-2026-002', 'BCL-26-KGL504', 'co-ship-2', 'Kigali Builders Depot', '+250 788 120 440',
    'rt-kla-kgl', 'veh-2', 'drv-2', 'gt-construction', 'CROSS_BORDER', 'Kampala', 'Uganda',
    'Kigali', 'Rwanda', 'Katuna', 'CLEARED', 'CBP-KTN-26018', 'WB-2026-0148',
    14200, 'tonnes', 180, 5400000, iso(-2), iso(1), null, 'IN_TRANSIT',
    'Galvanised steel beams and industrial fasteners', iso(-2)
  );
  insertShipment.run(
    'shp-3', 'BCL-SHP-2026-003', 'BCL-26-EBB219', 'co-ship-3', 'Mulago Regional Pharmacy', '+256 782 310 990',
    'rt-ebb-kla', 'veh-3', 'drv-3', 'gt-pharma', 'INTERNATIONAL', 'Entebbe', 'Uganda',
    'Kampala', 'Uganda', 'Entebbe Cargo Terminal', 'CLEARED', 'AWB-EBB-99012', 'AWB-707-4491820',
    1850, 'kg', 34, 1450000, iso(-5), iso(-4), iso(-4), 'DELIVERED',
    'Airfreight medical diagnostic kits cleared at Entebbe', iso(-5)
  );
  insertShipment.run(
    'shp-4', 'BCL-SHP-2026-004', 'BCL-26-JBA773', 'co-ship-1', 'Equatoria Relief Supplies', '+211 912 400 882',
    'rt-kla-jba', 'veh-4', 'drv-4', 'gt-fmcg', 'CROSS_BORDER', 'Kampala', 'Uganda',
    'Juba', 'South Sudan', 'Elegu / Nimule', 'ENTRY_PREPARED', 'CBP-ELG-26077', 'WB-2026-0155',
    26000, 'tonnes', 600, 9800000, iso(-1), iso(2), null, 'IN_TRANSIT',
    'Packaged dry food rations bound for Juba depot', iso(-1)
  );
  insertShipment.run(
    'shp-5', 'BCL-SHP-2026-005', 'BCL-26-MBR108', 'co-ship-2', 'Ankole Hardware Centre', '+256 752 880 120',
    'rt-kla-mba-ug', 'veh-3', 'drv-3', 'gt-general', 'DOMESTIC', 'Kampala', 'Uganda',
    'Mbarara', 'Uganda', null, 'NOT_REQUIRED', null, 'WB-2026-0131',
    6400, 'kg', 95, 1950000, iso(-8), iso(-7), iso(-7), 'DELIVERED',
    'Delivered ahead of schedule with signed delivery note', iso(-8)
  );

  // Tracking events for shipments
  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO tracking_events (id, shipmentId, status, location, city, country, latitude, longitude, notes, isPublic, recordedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const events = [
    ['te-1', 'shp-1', 'BOOKING_RECEIVED', 'Mombasa Port Desk', 'Mombasa', 'Kenya', -4.0435, 39.6682, 'Booking confirmed and container release scheduled', iso(-3)],
    ['te-2', 'shp-1', 'DISPATCHED', 'Miritini Freight Yard', 'Mombasa', 'Kenya', -4.0012, 39.5891, 'Container loaded onto UBK 412T and sealed', iso(-2)],
    ['te-3', 'shp-1', 'IN_TRANSIT', 'Nairobi Northern Bypass', 'Nairobi', 'Kenya', -1.2195, 36.8856, 'Passed weighbridge within axle load limits', iso(-1)],
    ['te-4', 'shp-1', 'CUSTOMS_PROCESSING', 'Malaba One-Stop Border Post', 'Malaba', 'Uganda', 0.6352, 34.1811, 'Border documentation submitted for clearance verification', iso(0)],
    ['te-5', 'shp-2', 'BOOKING_RECEIVED', 'Kampala Industrial Area', 'Kampala', 'Uganda', 0.3136, 32.5811, 'Cargo booked for Kigali cross-border haulage', iso(-2)],
    ['te-6', 'shp-2', 'DISPATCHED', 'Ntinda Dispatch Depot', 'Kampala', 'Uganda', 0.3476, 32.6152, 'Loaded and dispatched via Masaka-Mbarara highway', iso(-1)],
    ['te-7', 'shp-2', 'IN_TRANSIT', 'Mbarara Transit Checkpoint', 'Mbarara', 'Uganda', -0.6167, 30.6583, 'Proceeding smoothly toward Katuna border post', iso(0)],
    ['te-8', 'shp-3', 'WAREHOUSE_RECEIVED', 'Entebbe Air Cargo Terminal', 'Entebbe', 'Uganda', 0.0424, 32.4435, 'Airfreight consignment received and inspected', iso(-5)],
    ['te-9', 'shp-3', 'OUT_FOR_DELIVERY', 'Entebbe-Kampala Expressway', 'Kampala', 'Uganda', 0.2121, 32.5210, 'Cleared and out for final delivery', iso(-4)],
    ['te-10', 'shp-3', 'DELIVERED', 'Mulago Receiving Bay', 'Kampala', 'Uganda', 0.3389, 32.5761, 'Received in good condition and signed off', iso(-4)],
    ['te-11', 'shp-4', 'DISPATCHED', 'Kampala North Yard', 'Kampala', 'Uganda', 0.3612, 32.5681, 'Dispatched on Kampala–Gulu–Elegu corridor', iso(-1)],
    ['te-12', 'shp-4', 'IN_TRANSIT', 'Gulu Highway Checkpoint', 'Gulu', 'Uganda', 2.7724, 32.2881, 'Approaching Elegu border post for transit processing', iso(0)],
    ['te-13', 'shp-5', 'DELIVERED', 'Mbarara High Street Depot', 'Mbarara', 'Uganda', -0.6072, 30.6545, 'Consignment handed over and verified', iso(-7)],
  ];
  for (const e of events) insertEvent.run(...e);

  // Sample RFQ + multi-transporter bids
  db.prepare(`
    INSERT OR IGNORE INTO rfqs (id, rfqNumber, title, shipperCompanyId, originCity, originCountry, destCity, destCountry, routeId, goodsTypeId, weightKg, quantity, vehicleType, loadingDate, basePrice, currency, description, status)
    VALUES ('rfq-1', 'BCL-RFQ-2026-101', '28T Steel Coils — Mombasa to Kampala', 'co-ship-2', 'Mombasa', 'Kenya', 'Kampala', 'Uganda', 'rt-mba-kla', 'gt-construction', 28000, 12, 'TRAILER', ?, 12500000, 'UGX', 'Requires flatbed trailer with chains, tarpaulins, and valid COMESA transit permit.', 'QUOTED')
  `).run(iso(3));

  db.prepare(`
    INSERT OR IGNORE INTO quotes (id, rfqId, transporterId, amount, currency, validUntil, notes, status)
    VALUES
      ('qt-1', 'rfq-1', 'co-trans-1', 12200000, 'UGX', ?, 'Includes Malaba border escort & transit insurance', 'PENDING'),
      ('qt-2', 'rfq-1', 'co-trans-2', 11950000, 'UGX', ?, 'Available immediately at Mombasa Miritini yard', 'PENDING')
  `).run(iso(5), iso(5));

  // Sample Invoices + Payments (Cash, Bank, MTN Mobile Money, Airtel Money) + Expenses
  const insertInvoice = db.prepare(`
    INSERT OR IGNORE INTO invoices (id, invoiceNumber, shipmentId, companyId, freightAmount, otherCharges, vatRate, vatAmount, totalAmount, paidAmount, balanceDue, currency, status, invoiceDate, dueDate, paidDate, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UGX', ?, ?, ?, ?, ?)
  `);
  insertInvoice.run('inv-1', 'BCL-INV-2026-1001', 'shp-1', 'co-ship-1', 12800000, 650000, 0, 0, 13450000, 7000000, 6450000, 'PARTIALLY_PAID', iso(-2), iso(12), null, 'Zero-rated international transit freight + Malaba documentation handling');
  insertInvoice.run('inv-2', 'BCL-INV-2026-1002', 'shp-3', 'co-ship-3', 1450000, 150000, 18, 288000, 1888000, 1888000, 0, 'PAID', iso(-4), iso(10), iso(-3), 'Entebbe air-cargo clearance & Kampala delivery');
  insertInvoice.run('inv-3', 'BCL-INV-2026-1003', 'shp-5', 'co-ship-2', 1950000, 0, 18, 351000, 2301000, 0, 2301000, 'ISSUED', iso(-7), iso(7), null, 'Domestic haulage Kampala to Mbarara');

  const insertPayment = db.prepare(`
    INSERT OR IGNORE INTO payments (id, invoiceId, amount, currency, paymentMethod, referenceNumber, payerName, payerPhone, paymentDate, reconciliationStatus, notes)
    VALUES (?, ?, ?, 'UGX', ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPayment.run('pay-1', 'inv-1', 5000000, 'BANK_TRANSFER', 'STN-UG-8849201', 'Nile Agro Exporters Ltd', null, iso(-2), 'RECONCILED', 'Initial mobilisation bank transfer');
  insertPayment.run('pay-2', 'inv-1', 2000000, 'MTN_MOMO', 'MOMO-261118-99421', 'Grace Namukasa', '+256 772 000 101', iso(-1), 'RECORDED', 'Border clearance advance via MTN Mobile Money');
  insertPayment.run('pay-3', 'inv-2', 1888000, 'AIRTEL_MONEY', 'AIRTEL-261116-44108', 'Sarah Kansiime', '+256 752 310 990', iso(-3), 'RECONCILED', 'Full settlement via Airtel Money');

  const insertExpense = db.prepare(`
    INSERT OR IGNORE INTO expenses (id, shipmentId, vehicleId, transporterCompanyId, category, amount, currency, paymentMethod, referenceNumber, expenseDate, description)
    VALUES (?, ?, ?, ?, ?, ?, 'UGX', ?, ?, ?, ?)
  `);
  insertExpense.run('exp-1', 'shp-1', 'veh-1', null, 'FUEL', 2850000, 'BANK_TRANSFER', 'FUEL-CARD-091', iso(-3), 'Diesel uplift 540L — Mombasa–Malaba–Kampala run');
  insertExpense.run('exp-2', 'shp-1', 'veh-1', null, 'BORDER_CUSTOMS', 420000, 'CASH', 'RCPT-MLB-104', iso(0), 'Malaba parking, weighbridge & border facilitation fees');
  insertExpense.run('exp-3', 'shp-1', 'veh-1', null, 'DRIVER_ALLOWANCE', 350000, 'MTN_MOMO', 'MOMO-DRV-221', iso(-3), 'Driver safari allowance — Moses Ssemakula');
  insertExpense.run('exp-4', 'shp-2', 'veh-2', null, 'FUEL', 1240000, 'CASH', 'FUEL-KLA-508', iso(-2), 'Diesel uplift — Kampala to Kigali');
  insertExpense.run('exp-5', 'shp-4', 'veh-4', 'co-trans-1', 'TRANSPORTER_PAYOUT', 7200000, 'BANK_TRANSFER', 'EFT-TRN-772', iso(-1), 'Subcontracted transporter haulage advance — EastCorridor Hauliers');
  insertExpense.run('exp-6', 'shp-3', 'veh-3', null, 'FUEL', 145000, 'AIRTEL_MONEY', 'AIR-FUEL-112', iso(-4), 'Entebbe–Kampala shuttle fuel');
  insertExpense.run('exp-7', 'shp-5', 'veh-3', null, 'FUEL', 460000, 'CASH', 'FUEL-MBR-044', iso(-8), 'Kampala–Mbarara return diesel');
}

export function newId(): string {
  return crypto.randomUUID();
}
