import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bainz-api-test-'));
process.env.SQLITE_DB_PATH = path.join(tmpRoot, 'test-bainz.db');
process.env.UPLOAD_DIR = path.join(tmpRoot, 'uploads');
process.env.JWT_SECRET = 'test_jwt_secret_key_for_automated_verification_suite_123456';
process.env.ALLOW_DEMO_WORKSPACES = 'false';

let server: http.Server;
let baseUrl = '';

async function api(
  urlPath: string,
  options: {
    method?: string;
    token?: string;
    cookie?: string;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  return {
    status: res.status,
    headers: res.headers,
    setCookie: res.headers.get('set-cookie'),
    data: data as Record<string, any>,
  };
}

describe('Bainz Cargo & Logistics Ltd — API & Security Integration Suite', () => {
  let superAdminToken = '';
  let superAdminCookie = '';
  let opsToken = '';
  let customerAToken = '';
  let customerAId = '';
  let customerBToken = '';
  let customerBId = '';
  let transporter1Token = '';
  let transporter1Id = '';
  let transporter2Id = '';
  let unverifiedTransporterId = '';
  let clearingAgentId = '';
  let t1VehicleId = '';
  let t1DriverId = '';
  let t2VehicleId = '';
  let t2DriverId = '';
  let shipmentAId = '';
  let shipmentATracking = '';
  let shipmentBId = '';
  let legAId = '';

  before(async () => {
    const mod = await import('../server.ts');
    const created = await mod.createApp({ attachVite: false });
    server = created.server;
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('reports healthy service status and uninitialized production setup state', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.currency, 'UGX');

    const status = await api('/api/auth/status');
    assert.equal(status.status, 200);
    assert.equal(status.data.needsSetup, true);
    assert.equal(status.data.allowDemoWorkspaces, false);
  });

  it('blocks preview workspace endpoints when ALLOW_DEMO_WORKSPACES=false', async () => {
    const ws = await api('/api/auth/workspaces');
    assert.equal(ws.status, 403);

    const sw = await api('/api/auth/switch-workspace', { method: 'POST', body: { role: 'SUPER_ADMIN' } });
    assert.equal(sw.status, 403);

    const qc = await api('/api/auth/quick-customer', {
      method: 'POST',
      body: { companyName: 'Test Co', name: 'Tester', phone: '+256700000001' },
    });
    assert.equal(qc.status, 403);
  });

  it('enforces Super Admin allowlist & strong password policy, initializes first SUPER_ADMIN once, and supports cookie auth', async () => {
    const unauthorizedSetup = await api('/api/auth/setup', {
      method: 'POST',
      body: { name: 'Unauthorized User', email: 'unauthorized@bainz.co.ug', password: 'Bainz!Admin#2026' },
    });
    assert.equal(unauthorizedSetup.status, 403);

    const weak = await api('/api/auth/setup', {
      method: 'POST',
      body: { name: 'Admin User', email: 'anthonykuc8@gmail.com', password: 'password123' },
    });
    assert.equal(weak.status, 422);

    const setup = await api('/api/auth/setup', {
      method: 'POST',
      body: {
        name: 'Primary Super Admin',
        email: 'anthonykuc8@gmail.com',
        password: 'Bainz!Admin#2026',
        phone: '+256701000001',
      },
    });
    assert.equal(setup.status, 201);
    assert.ok(setup.data.token);
    assert.ok(setup.setCookie && setup.setCookie.includes('bcl_token='));
    assert.ok(setup.setCookie.includes('HttpOnly'));
    superAdminToken = setup.data.token;
    superAdminCookie = setup.setCookie.split(';')[0];

    // Second setup attempt must lock out
    const secondSetup = await api('/api/auth/setup', {
      method: 'POST',
      body: {
        name: 'Attacker Admin',
        email: 'attacker@bainz.co.ug',
        password: 'Bainz!Admin#2026',
      },
    });
    assert.equal(secondSetup.status, 403);

    // Cookie-based /api/auth/me works without Authorization header
    const me = await api('/api/auth/me', { cookie: superAdminCookie });
    assert.equal(me.status, 200);
    assert.equal(me.data.role, 'SUPER_ADMIN');

    const statusAfter = await api('/api/auth/status');
    assert.equal(statusAfter.data.needsSetup, false);
  });

  it('creates Operations user, registers two Customers, prevents duplicate emails, and enforces tenant isolation', async () => {
    const createOps = await api('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'Kampala Operations Officer',
        email: 'ops@bainz.co.ug',
        password: 'Bainz!Ops#2026',
        role: 'OPERATIONS',
        mustChangePassword: false,
      },
    });
    assert.equal(createOps.status, 201);

    const opsLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'ops@bainz.co.ug', password: 'Bainz!Ops#2026' },
    });
    assert.equal(opsLogin.status, 200);
    opsToken = opsLogin.data.token;

    const regA = await api('/api/auth/register-customer', {
      method: 'POST',
      body: {
        companyName: 'Nile Traders Ltd',
        name: 'Grace Namukasa',
        email: 'grace@niletraders.ug',
        phone: '+256772111222',
        city: 'Kampala',
        password: 'Customer!Pass#2026',
      },
    });
    assert.equal(regA.status, 201);
    customerAToken = regA.data.token;
    customerAId = regA.data.user.customerId;

    const dup = await api('/api/auth/register-customer', {
      method: 'POST',
      body: {
        companyName: 'Duplicate Nile Traders',
        name: 'Grace Two',
        email: 'grace@niletraders.ug',
        phone: '+256772111223',
        password: 'Customer!Pass#2026',
      },
    });
    assert.equal(dup.status, 409);

    const regB = await api('/api/auth/register-customer', {
      method: 'POST',
      body: {
        companyName: 'Equator Hardware Ltd',
        name: 'Samuel Kato',
        email: 'samuel@equator.ug',
        phone: '+256772333444',
        city: 'Entebbe',
        password: 'Customer!Pass#2026',
      },
    });
    assert.equal(regB.status, 201);
    customerBToken = regB.data.token;
    customerBId = regB.data.user.customerId;

    // Customer cannot view audit logs or users
    const denied = await api('/api/users', { token: customerAToken });
    assert.equal(denied.status, 403);
  });

  it('handles multi-leg shipments, unique tracking numbers, public redaction, and cross-tenant IDOR protection', async () => {
    const shpA = await api('/api/shipments', {
      method: 'POST',
      token: opsToken,
      body: {
        customerId: customerAId,
        shipmentMode: 'MULTIMODAL',
        cargoScope: 'INTERNATIONAL',
        cargoDescription: 'Solar Inverters & Lithium Battery Packs',
        originCountry: 'Kenya',
        originCity: 'Mombasa',
        originPortAirport: 'Port of Mombasa',
        borderPost: 'Malaba OSBP',
        destCountry: 'Uganda',
        destCity: 'Kampala',
        deliveryAddress: 'Plot 14 Ntinda Industrial Area',
        weightKg: 14500,
        agreedCustomerRevenue: 18500000,
        currency: 'UGX',
        legs: [
          {
            transportMode: 'ROAD',
            originLocation: 'Port of Mombasa',
            originCountry: 'Kenya',
            destLocation: 'Malaba OSBP',
            destCountry: 'Kenya/Uganda',
          },
          {
            transportMode: 'ROAD',
            originLocation: 'Malaba OSBP',
            originCountry: 'Uganda',
            destLocation: 'Kampala Industrial Area',
            destCountry: 'Uganda',
          },
        ],
      },
    });
    assert.equal(shpA.status, 201);
    shipmentAId = shpA.data.id;
    shipmentATracking = shpA.data.trackingNumber;
    assert.ok(shipmentATracking.startsWith('BCL-'));

    const shpB = await api('/api/shipments', {
      method: 'POST',
      token: opsToken,
      body: {
        customerId: customerBId,
        shipmentMode: 'AIR',
        cargoScope: 'INTERNATIONAL',
        cargoDescription: 'Medical Diagnostic Reagents',
        originCountry: 'UAE',
        originCity: 'Dubai',
        destCountry: 'Uganda',
        destCity: 'Entebbe',
        agreedCustomerRevenue: 9200000,
        currency: 'UGX',
      },
    });
    assert.equal(shpB.status, 201);
    shipmentBId = shpB.data.id;
    assert.notEqual(shpB.data.trackingNumber, shipmentATracking);

    // Cross-tenant isolation: Customer B cannot fetch Customer A's shipment
    const idorRead = await api(`/api/shipments/${shipmentAId}`, { token: customerBToken });
    assert.equal(idorRead.status, 403);

    // Customer A cannot file a support ticket pointing to Customer B's shipment
    const idorTicket = await api('/api/support', {
      method: 'POST',
      token: customerAToken,
      body: {
        shipmentId: shipmentBId,
        subject: 'Unauthorized shipment check',
        category: 'TRACKING',
        message: 'Testing cross-customer shipment validation.',
      },
    });
    assert.equal(idorTicket.status, 422);

    // Public tracking works and strips commercial figures & consignee PII
    const pub = await api(`/api/public/track/${shipmentATracking}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.data.shipment.trackingNumber, shipmentATracking);
    assert.equal(pub.data.shipment.agreedCustomerRevenue, undefined);
    assert.equal(pub.data.shipment.consigneePhone, undefined);

    const detailA = await api(`/api/shipments/${shipmentAId}`, { token: opsToken });
    assert.equal(detailA.status, 200);
    assert.equal(detailA.data.legs.length, 2);
    legAId = detailA.data.legs[0].id;
  });

  it('enforces transporter verification gate, competing RFQ bidding, management-only approval, and fleet ownership', async () => {
    const trn1 = await api('/api/transporters', {
      method: 'POST',
      token: opsToken,
      body: {
        businessName: 'Great Lakes Hauliers Ltd',
        contactPerson: 'Patrick Okello',
        phone: '+256772555111',
        country: 'Uganda',
        operatingRegions: 'Mombasa - Malaba - Kampala',
      },
    });
    assert.equal(trn1.status, 201);
    assert.equal(trn1.data.verificationStatus, 'PENDING_VERIFICATION');
    transporter1Id = trn1.data.id;

    const trn2 = await api('/api/transporters', {
      method: 'POST',
      token: opsToken,
      body: {
        businessName: 'Savannah Corridor Freight Ltd',
        contactPerson: 'Sarah Wanjiku',
        phone: '+254722888999',
        country: 'Kenya',
        operatingRegions: 'Mombasa - Nairobi - Kampala',
      },
    });
    assert.equal(trn2.status, 201);
    transporter2Id = trn2.data.id;

    const unv = await api('/api/transporters', {
      method: 'POST',
      token: opsToken,
      body: {
        businessName: 'Unverified Express Co',
        phone: '+256700999000',
      },
    });
    assert.equal(unv.status, 201);
    unverifiedTransporterId = unv.data.id;

    // Unverified transporter blocked from leg assignment & RFQ invitation
    const blockedLeg = await api(`/api/shipments/${shipmentAId}/legs/${legAId}`, {
      method: 'PATCH',
      token: opsToken,
      body: { transporterId: unverifiedTransporterId },
    });
    assert.equal(blockedLeg.status, 403);

    const blockedRfq = await api('/api/procurement/rfqs', {
      method: 'POST',
      token: opsToken,
      body: {
        title: 'Mombasa to Malaba Container Haulage',
        shipmentId: shipmentAId,
        shipmentLegId: legAId,
        originLocation: 'Port of Mombasa',
        destLocation: 'Malaba OSBP',
        pickupDate: '2026-12-02',
        invitedTransporterIds: [unverifiedTransporterId],
      },
    });
    assert.equal(blockedRfq.status, 403);

    // Operations cannot verify transporters (Management / Super Admin only)
    const opsVerify = await api(`/api/transporters/${transporter1Id}/verify`, {
      method: 'PATCH',
      token: opsToken,
      body: { verificationStatus: 'VERIFIED' },
    });
    assert.equal(opsVerify.status, 403);

    // Super Admin verifies trn1 and trn2
    const ver1 = await api(`/api/transporters/${transporter1Id}/verify`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { verificationStatus: 'VERIFIED', verificationNotes: 'TIN & GIT Insurance verified' },
    });
    assert.equal(ver1.status, 200);
    const ver2 = await api(`/api/transporters/${transporter2Id}/verify`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { verificationStatus: 'VERIFIED', verificationNotes: 'COMESA & licence verified' },
    });
    assert.equal(ver2.status, 200);

    // Create fleet & drivers for trn1 and trn2, plus TRANSPORTER_ADMIN user for trn1
    const v1 = await api('/api/vehicles', {
      method: 'POST',
      token: opsToken,
      body: { transporterId: transporter1Id, registrationNo: 'UBD412K', type: 'TRAILER', capacityTonnes: 34 },
    });
    assert.equal(v1.status, 201);
    t1VehicleId = v1.data.id;

    const d1 = await api('/api/drivers', {
      method: 'POST',
      token: opsToken,
      body: { transporterId: transporter1Id, name: 'Moses Ssemogerere', phone: '+256774100200', licenseNo: 'UG-DL-9910' },
    });
    assert.equal(d1.status, 201);
    t1DriverId = d1.data.id;

    const v2 = await api('/api/vehicles', {
      method: 'POST',
      token: opsToken,
      body: { transporterId: transporter2Id, registrationNo: 'KDL890P', type: 'CONTAINER_CARRIER', capacityTonnes: 40 },
    });
    assert.equal(v2.status, 201);
    t2VehicleId = v2.data.id;

    const d2 = await api('/api/drivers', {
      method: 'POST',
      token: opsToken,
      body: { transporterId: transporter2Id, name: 'John Mwangi', phone: '+254711222333', licenseNo: 'KE-DL-5511' },
    });
    assert.equal(d2.status, 201);
    t2DriverId = d2.data.id;

    const createT1User = await api('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'Patrick Okello (GLH)',
        email: 'dispatch@glh.ug',
        password: 'Transporter!Pass#2026',
        role: 'TRANSPORTER_ADMIN',
        transporterId: transporter1Id,
        mustChangePassword: false,
      },
    });
    assert.equal(createT1User.status, 201);
    const t1Login = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'dispatch@glh.ug', password: 'Transporter!Pass#2026' },
    });
    assert.equal(t1Login.status, 200);
    transporter1Token = t1Login.data.token;

    // Create RFQ inviting trn1 and trn2
    const rfq = await api('/api/procurement/rfqs', {
      method: 'POST',
      token: opsToken,
      body: {
        title: 'Mombasa → Malaba Leg 1 Haulage',
        shipmentId: shipmentAId,
        shipmentLegId: legAId,
        customerId: customerAId,
        originLocation: 'Port of Mombasa',
        destLocation: 'Malaba OSBP',
        pickupDate: '2026-12-03',
        currency: 'UGX',
        targetBudget: 7500000,
        invitedTransporterIds: [transporter1Id, transporter2Id],
      },
    });
    assert.equal(rfq.status, 201);
    const rfqId = rfq.data.id;

    // Both invited transporters can submit competing bids even after status transitions to QUOTED
    const bid1 = await api(`/api/procurement/rfqs/${rfqId}/bids`, {
      method: 'POST',
      token: transporter1Token,
      body: { quotedAmount: 7200000, currency: 'UGX', estimatedTransitDays: 3, proposedVehicleType: 'TRAILER' },
    });
    assert.equal(bid1.status, 201);

    const bid2 = await api(`/api/procurement/rfqs/${rfqId}/bids`, {
      method: 'POST',
      token: opsToken,
      body: { transporterId: transporter2Id, quotedAmount: 6950000, currency: 'UGX', estimatedTransitDays: 4 },
    });
    assert.equal(bid2.status, 201);

    // Operations CANNOT approve/award directly (Management / Super Admin only)
    const opsAwardDenied = await api(`/api/procurement/rfqs/${rfqId}/approve/${bid1.data.id}`, {
      method: 'POST',
      token: opsToken,
      body: { approvalRationale: 'Strong safety record and faster 3-day transit commitment.' },
    });
    assert.equal(opsAwardDenied.status, 403);

    // Super Admin approves bid1
    const award = await api(`/api/procurement/rfqs/${rfqId}/approve/${bid1.data.id}`, {
      method: 'POST',
      token: superAdminToken,
      body: { approvalRationale: 'Selected Great Lakes Hauliers for verified GIT insurance and faster 3-day transit.' },
    });
    assert.equal(award.status, 200);
    const assignmentId = award.data.assignment.id;

    // Cross-company fleet isolation: Transporter 1 cannot dispatch Transporter 2's vehicle or driver
    const badDispatch = await api(`/api/procurement/assignments/${assignmentId}/dispatch`, {
      method: 'PATCH',
      token: transporter1Token,
      body: { vehicleId: t2VehicleId, driverId: t2DriverId },
    });
    assert.equal(badDispatch.status, 400);

    // Valid dispatch using own vehicle and driver
    const goodDispatch = await api(`/api/procurement/assignments/${assignmentId}/dispatch`, {
      method: 'PATCH',
      token: transporter1Token,
      body: { vehicleId: t1VehicleId, driverId: t1DriverId },
    });
    assert.equal(goodDispatch.status, 200);

    // Transporter 1 cannot assign trn2's vehicle on the leg directly
    const badLegPatch = await api(`/api/shipments/${shipmentAId}/legs/${legAId}`, {
      method: 'PATCH',
      token: transporter1Token,
      body: { vehicleId: t2VehicleId, status: 'IN_TRANSIT' },
    });
    assert.equal(badLegPatch.status, 400);

    // Transporter 1 updates leg status to IN_TRANSIT
    const goodLegPatch = await api(`/api/shipments/${shipmentAId}/legs/${legAId}`, {
      method: 'PATCH',
      token: transporter1Token,
      body: { status: 'IN_TRANSIT' },
    });
    assert.equal(goodLegPatch.status, 200);
  });

  it('validates manual status override, clearManualOverride, and digital POD signature image validation', async () => {
    const manual = await api(`/api/shipments/${shipmentAId}/status`, {
      method: 'PATCH',
      token: opsToken,
      body: { status: 'CUSTOMS_PROCESSING', reason: 'Border document inspection at Malaba' },
    });
    assert.equal(manual.status, 200);
    assert.equal(manual.data.manualStatusOverride, 1);

    const cleared = await api(`/api/shipments/${shipmentAId}/status`, {
      method: 'PATCH',
      token: opsToken,
      body: { status: 'IN_TRANSIT', reason: 'Cleared Malaba border check', clearManualOverride: true },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.manualStatusOverride, 0);

    // Reject forged non-image signatureDataUrl
    const badSig = await api(`/api/shipments/${shipmentAId}/deliver`, {
      method: 'POST',
      token: opsToken,
      body: {
        shipmentLegId: legAId,
        recipientName: 'Malaba Yard Supervisor',
        signatureDataUrl: 'data:text/html;base64,PHNjcmlwdD4=',
      },
    });
    assert.equal(badSig.status, 422);

    // Valid PNG data URL accepted for Leg 1 handover (multi-leg shipment stays non-DELIVERED until all legs finish)
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const goodPod = await api(`/api/shipments/${shipmentAId}/deliver`, {
      method: 'POST',
      token: opsToken,
      body: {
        shipmentLegId: legAId,
        recipientName: 'Malaba Handover Officer',
        signatureDataUrl: validPng,
      },
    });
    assert.equal(goodPod.status, 201);
    assert.equal(goodPod.data.isFinalDelivered, false);
  });

  it('creates customs case and atomically synchronizes duties/clearing expenses on PATCH', async () => {
    const agent = await api('/api/clearing-agents', {
      method: 'POST',
      token: opsToken,
      body: {
        companyName: 'Borderline Customs Brokers Ltd',
        contactPerson: 'Annet Namono',
        phone: '+256701444555',
        borderPosts: 'Malaba OSBP, Busia',
        licenceNumber: 'URA-CA-2026-88',
      },
    });
    assert.equal(agent.status, 201);
    clearingAgentId = agent.data.id;

    const cCase = await api('/api/customs/cases', {
      method: 'POST',
      token: opsToken,
      body: {
        shipmentId: shipmentAId,
        clearingAgentId,
        clearanceLocation: 'Malaba OSBP',
        declarationRef: 'UG-C400-8812',
        dutiesTaxesAmount: 2400000,
        clearingFeeAmount: 650000,
        currency: 'UGX',
      },
    });
    assert.equal(cCase.status, 201);

    const updatedCase = await api(`/api/customs/cases/${cCase.data.id}`, {
      method: 'PATCH',
      token: opsToken,
      body: {
        dutiesTaxesAmount: 2650000,
        clearingFeeAmount: 700000,
        status: 'CLEARED',
      },
    });
    assert.equal(updatedCase.status, 200);
    assert.equal(updatedCase.data.status, 'CLEARED');

    const expenses = await api(`/api/finance/expenses?shipmentId=${shipmentAId}`, { token: opsToken });
    assert.equal(expenses.status, 200);
    const dutyExp = expenses.data.data.find((e: Record<string, any>) => e.customsCaseId === cCase.data.id && e.category === 'CUSTOMS_DUTIES');
    const feeExp = expenses.data.data.find((e: Record<string, any>) => e.customsCaseId === cCase.data.id && e.category === 'CLEARING_AGENT');
    assert.equal(dutyExp.amount, 2650000);
    assert.equal(feeExp.amount, 700000);
  });

  it('enforces AR credit-note & payment bounds and AP approval workflow before payout', async () => {
    // 1. Create AR Customer Invoice
    const inv = await api('/api/finance/customer-invoices', {
      method: 'POST',
      token: superAdminToken,
      body: {
        shipmentId: shipmentAId,
        customerId: customerAId,
        vatRate: 0,
        currency: 'UGX',
        invoiceDate: '2026-11-30',
        items: [{ description: 'Multimodal Freight Mombasa to Kampala', quantity: 1, unitPrice: 10000000 }],
      },
    });
    assert.equal(inv.status, 201);
    const invId = inv.data.id;

    // Credit note exceeding balance must be rejected (422)
    const badCn = await api(`/api/finance/customer-invoices/${invId}/credit-note`, {
      method: 'POST',
      token: superAdminToken,
      body: { amount: 12000000, reason: 'Over-credit check' },
    });
    assert.equal(badCn.status, 422);

    const goodCn = await api(`/api/finance/customer-invoices/${invId}/credit-note`, {
      method: 'POST',
      token: superAdminToken,
      body: { amount: 500000, reason: 'Agreed demurrage waiver' },
    });
    assert.equal(goodCn.status, 201);

    // Currency mismatch payment rejected (422)
    const badCurrencyPay = await api('/api/finance/customer-payments', {
      method: 'POST',
      token: superAdminToken,
      body: {
        invoiceId: invId,
        amount: 9500000,
        currency: 'USD',
        paymentMethod: 'BANK_TRANSFER',
        paymentDate: '2026-11-30',
      },
    });
    assert.equal(badCurrencyPay.status, 422);

    // Overpayment rejected (422)
    const overPay = await api('/api/finance/customer-payments', {
      method: 'POST',
      token: superAdminToken,
      body: {
        invoiceId: invId,
        amount: 9600000,
        currency: 'UGX',
        paymentMethod: 'BANK_TRANSFER',
        paymentDate: '2026-11-30',
      },
    });
    assert.equal(overPay.status, 422);

    // Exact balance payment succeeds
    const goodPay = await api('/api/finance/customer-payments', {
      method: 'POST',
      token: superAdminToken,
      body: {
        invoiceId: invId,
        amount: 9500000,
        currency: 'UGX',
        paymentMethod: 'BANK_TRANSFER',
        referenceNumber: 'STN-998811',
        paymentDate: '2026-11-30',
      },
    });
    assert.equal(goodPay.status, 201);

    // 2. Transporter submits AP invoice (starts PENDING_APPROVAL)
    const tInv = await api('/api/finance/transporter-invoices', {
      method: 'POST',
      token: transporter1Token,
      body: {
        supplierInvoiceNo: 'GLH-INV-2026-01',
        shipmentId: shipmentAId,
        amount: 7200000,
        currency: 'UGX',
        invoiceDate: '2026-11-30',
      },
    });
    assert.equal(tInv.status, 201);
    assert.equal(tInv.data.status, 'PENDING_APPROVAL');
    const tInvId = tInv.data.id;

    // Settlement blocked until approved
    const blockedSettle = await api('/api/finance/transporter-payments', {
      method: 'POST',
      token: superAdminToken,
      body: {
        transporterInvoiceId: tInvId,
        amount: 7200000,
        currency: 'UGX',
        paymentMethod: 'BANK_TRANSFER',
        paymentDate: '2026-11-30',
      },
    });
    assert.equal(blockedSettle.status, 400);

    // Approve then settle
    const approvedTinv = await api(`/api/finance/transporter-invoices/${tInvId}/approve`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { status: 'APPROVED' },
    });
    assert.equal(approvedTinv.status, 200);

    const settled = await api('/api/finance/transporter-payments', {
      method: 'POST',
      token: superAdminToken,
      body: {
        transporterInvoiceId: tInvId,
        amount: 7200000,
        currency: 'UGX',
        paymentMethod: 'BANK_TRANSFER',
        referenceNumber: 'BCL-SETTLE-01',
        paymentDate: '2026-11-30',
      },
    });
    assert.equal(settled.status, 201);

    // Profitability & executive dashboard load accurately
    const dash = await api('/api/finance/analytics/dashboard', { token: superAdminToken });
    assert.equal(dash.status, 200);
    assert.ok(dash.data.summary.totalBilledUgx >= 9500000);
    assert.ok(dash.data.summary.totalCollectedUgx >= 9500000);
    assert.ok(dash.data.startupProgress);
    assert.ok(dash.data.startupProgress.customersCount >= 2);
    assert.ok(dash.data.startupProgress.verifiedTransportersCount >= 2);
    assert.ok(dash.data.startupProgress.invoicesCount >= 1);
    assert.ok(dash.data.startupProgress.routesCount >= 7);
  });

  it('exposes safe non-secret Supabase config/status and blocks JWT exchange when Supabase is unconfigured', async () => {
    const pubCfg = await api('/api/public/supabase-config');
    assert.equal(pubCfg.status, 200);
    assert.equal(typeof pubCfg.data.configured, 'boolean');
    assert.equal(typeof pubCfg.data.url, 'string');
    assert.equal(pubCfg.data.serviceRoleKey, undefined);

    const sbStatus = await api('/api/auth/supabase-status');
    assert.equal(sbStatus.status, 200);
    assert.equal(sbStatus.data.authReachable, false);
    assert.equal(sbStatus.data.serviceRoleKey, undefined);

    const exchange = await api('/api/auth/supabase-exchange', {
      method: 'POST',
      body: { accessToken: 'invalid.jwt.payload.token' },
    });
    assert.equal(exchange.status, 503);
  });

  it('validates simplified cargo ops: customer codes & duplicates, direct transport assignment, POD guard, quote-to-invoice & operational reports', async () => {
    // 1. Customer code auto-generation & duplicate prevention (409)
    const c1 = await api('/api/customers', {
      method: 'POST',
      token: opsToken,
      body: {
        companyName: 'Rwenzori Coffee Exporters Ltd',
        contactPerson: 'Sarah Kintu',
        phone: '+256772900100',
        email: 'exports@rwenzoricoffee.ug',
        city: 'Kasese',
        country: 'Uganda',
      },
    });
    assert.equal(c1.status, 201);
    assert.ok(String(c1.data.customerCode || '').startsWith('BCL-CUS-'));
    const newCustId = c1.data.id;

    const dupCust = await api('/api/customers', {
      method: 'POST',
      token: opsToken,
      body: {
        companyName: 'Duplicate Coffee Co',
        phone: '+256772900101',
        email: 'exports@rwenzoricoffee.ug',
      },
    });
    assert.equal(dupCust.status, 409);

    const custDetail = await api(`/api/customers/${newCustId}`, { token: opsToken });
    assert.equal(custDetail.status, 200);
    assert.equal(custDetail.data.customer.id, newCustId);

    // 2. Direct shipment booking + direct transport assignment + verification gate
    const directShp = await api('/api/shipments', {
      method: 'POST',
      token: opsToken,
      body: {
        customerId: newCustId,
        shipmentMode: 'ROAD',
        cargoScope: 'CROSS_BORDER',
        cargoDescription: '420 Bags Robusta Export',
        packagingInfo: 'Jute Sacks on Pallets',
        specialInstructions: 'Keep dry and sealed',
        originCity: 'Kampala',
        originCountry: 'Uganda',
        destCity: 'Mombasa',
        destCountry: 'Kenya',
        packageCount: 420,
        weightKg: 25200,
        agreedCustomerRevenue: 6400000,
        additionalCharges: 350000,
        currency: 'UGX',
      },
    });
    assert.equal(directShp.status, 201);
    const directId = directShp.data.id;
    const directTrack = directShp.data.trackingNumber;

    // Blocked for unverified transporter
    const unverifiedAssign = await api(`/api/shipments/${directId}/transport`, {
      method: 'PATCH',
      token: opsToken,
      body: { transporterId: unverifiedTransporterId },
    });
    assert.equal(unverifiedAssign.status, 403);

    // Direct assignment succeeds for verified transporter + driver + vehicle
    const verifiedAssign = await api(`/api/shipments/${directId}/transport`, {
      method: 'PATCH',
      token: opsToken,
      body: {
        transporterId: transporter1Id,
        driverId: t1DriverId,
        vehicleId: t1VehicleId,
        vehicleReg: 'UBD412K',
        agreedCost: 4200000,
        currency: 'UGX',
      },
    });
    assert.equal(verifiedAssign.status, 200);

    // Update shipment details via PUT
    const updatedShp = await api(`/api/shipments/${directId}`, {
      method: 'PUT',
      token: opsToken,
      body: {
        packagingInfo: 'Vacuum Sealed Export Bags',
        additionalCharges: 400000,
      },
    });
    assert.equal(updatedShp.status, 200);
    assert.equal(updatedShp.data.additionalCharges, 400000);

    // 3. Cannot mark DELIVERED without POD (422)
    const blockedDeliver = await api(`/api/shipments/${directId}/status`, {
      method: 'PATCH',
      token: opsToken,
      body: { status: 'DELIVERED', location: 'Mombasa Port' },
    });
    assert.equal(blockedDeliver.status, 422);

    // Record checkpoint & confirm delivery with POD
    const chk = await api(`/api/shipments/${directId}/tracking`, {
      method: 'POST',
      token: opsToken,
      body: { status: 'IN_TRANSIT', location: 'Malaba OSBP', notes: 'Cleared border exit', isPublic: true },
    });
    assert.equal(chk.status, 201);

    const pod = await api(`/api/shipments/${directId}/deliver`, {
      method: 'POST',
      token: opsToken,
      body: {
        recipientName: 'Port Warehouse Supervisor',
        deliveryLocation: 'Mombasa Export Terminal Shed 4',
        conditionNotes: 'All 420 bags received intact',
        markFinalDelivery: true,
      },
    });
    assert.equal(pod.status, 201);
    assert.equal(pod.data.isFinalDelivered, true);

    const pubTrack = await api(`/api/public/track/${directTrack}`);
    assert.equal(pubTrack.status, 200);
    assert.equal(pubTrack.data.shipment.status, 'DELIVERED');
    assert.ok(pubTrack.data.deliveryConfirmation);
    assert.equal(pubTrack.data.deliveryConfirmation.deliveryLocation, 'Mombasa Export Terminal Shed 4');
    assert.equal(pubTrack.data.deliveryConfirmation.recipientName, undefined);

    // 4. Create quotation -> create invoice directly
    const qt = await api('/api/procurement/quotations', {
      method: 'POST',
      token: opsToken,
      body: {
        customerId: newCustId,
        shipmentMode: 'ROAD',
        cargoScope: 'DOMESTIC',
        originCity: 'Kasese',
        originCountry: 'Uganda',
        destCity: 'Kampala',
        destCountry: 'Uganda',
        cargoDescription: 'Processing Machinery',
        freightAmount: 3200000,
        customsHandling: 0,
        handlingStorage: 150000,
        currency: 'UGX',
      },
    });
    assert.equal(qt.status, 201);

    const invFromQt = await api(`/api/procurement/quotations/${qt.data.id}/create-invoice`, {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(invFromQt.status, 201);
    assert.ok(invFromQt.data.invoice.invoiceNumber);

    // 5. Operational dashboard & reports include real database counts
    const dash = await api('/api/finance/analytics/dashboard', { token: opsToken });
    assert.equal(dash.status, 200);
    assert.ok(dash.data.summary.deliveredShipments >= 1);
    assert.ok(dash.data.summary.registeredCustomers >= 3);
    assert.ok(Array.isArray(dash.data.recentActivity));
    assert.ok(Array.isArray(dash.data.delayedAlerts));

    const rep = await api('/api/finance/reports/summary', { token: opsToken });
    assert.equal(rep.status, 200);
    assert.ok(Array.isArray(rep.data.shipmentsByStatus));
    assert.ok(Array.isArray(rep.data.shipmentsByCustomer));
  });

  it('serves unauthenticated public dashboard metrics without minting sessions, updates users with tokenVersion revocation, streams POD signature PNG, clears customs refs, and persists all settings', async () => {
    // 1. Public operations overview serves aggregate metrics without issuing an auth session
    const pubDash = await api('/api/finance/analytics/public-dashboard');
    assert.equal(pubDash.status, 200);
    assert.ok(pubDash.data.summary);

    const pubSess = await api('/api/auth/public-session', { method: 'POST' });
    assert.equal(pubSess.status, 410);

    // Ensure legacy demo user does not exist
    const usersList = await api('/api/users', { token: superAdminToken });
    assert.equal(usersList.status, 200);
    const hasDemo = (usersList.data.data as Array<{ email: string }>).some((u) => u.email.includes('public-demo'));
    assert.equal(hasDemo, false);

    // 2. Edit user role/email/partner link, reset password, verify prior token revocation & new login
    const agentUserCreate = await api('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'Border Desk Clerk',
        email: 'clerk@bainz.co.ug',
        password: 'Clerk!Pass#2026',
        role: 'OPERATIONS',
        mustChangePassword: false,
      },
    });
    assert.equal(agentUserCreate.status, 201);
    const editUserId = agentUserCreate.data.id;

    const oldLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'clerk@bainz.co.ug', password: 'Clerk!Pass#2026' },
    });
    assert.equal(oldLogin.status, 200);
    const staleToken = oldLogin.data.token;

    const updatedUser = await api(`/api/users/${editUserId}`, {
      method: 'PUT',
      token: superAdminToken,
      body: {
        name: 'Annet Namono (Clearing)',
        email: 'annet.clearing@bainz.co.ug',
        role: 'CLEARING_AGENT',
        clearingAgentId,
        newPassword: 'Cleared!Agent#2026',
      },
    });
    assert.equal(updatedUser.status, 200);
    assert.equal(updatedUser.data.role, 'CLEARING_AGENT');
    assert.equal(updatedUser.data.clearingAgentId, clearingAgentId);

    // Prior JWT must be rejected due to tokenVersion increment
    const staleMe = await api('/api/auth/me', { token: staleToken });
    assert.equal(staleMe.status, 401);

    // New credentials work immediately
    const newLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'annet.clearing@bainz.co.ug', password: 'Cleared!Agent#2026' },
    });
    assert.equal(newLogin.status, 200);
    assert.equal(newLogin.data.user.role, 'CLEARING_AGENT');

    // 3. Customs case PATCH updates & clears declarationRef, clearanceLocation, and borderPostOrPort
    const detail = await api(`/api/shipments/${shipmentAId}`, { token: opsToken });
    assert.equal(detail.status, 200);
    const cCaseId = detail.data.customsCases[0].id;
    const patchCustoms = await api(`/api/customs/cases/${cCaseId}`, {
      method: 'PATCH',
      token: opsToken,
      body: {
        declarationRef: '',
        clearanceLocation: 'Busia OSBP',
        borderPostOrPort: 'Busia Border Post',
      },
    });
    assert.equal(patchCustoms.status, 200);
    assert.equal(patchCustoms.data.declarationRef, null);
    assert.equal(patchCustoms.data.clearanceLocation, 'Busia OSBP');
    assert.equal(patchCustoms.data.borderPostOrPort, 'Busia Border Post');

    // 4. POD signature endpoint streams PNG binary bytes
    const podId = detail.data.deliveryConfirmations[0].id;
    const sigRes = await fetch(`${baseUrl}/api/shipments/${shipmentAId}/deliveries/${podId}/signature`, {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    assert.equal(sigRes.status, 200);
    assert.equal(sigRes.headers.get('content-type'), 'image/png');
    const sigBytes = new Uint8Array(await sigRes.arrayBuffer());
    assert.equal(sigBytes[0], 0x89);
    assert.equal(sigBytes[1], 0x50); // 'P'
    assert.equal(sigBytes[2], 0x4e); // 'N'
    assert.equal(sigBytes[3], 0x47); // 'G'

    // 5. Company settings persistence for secondaryPhone, timezone, dateFormat, trackingPrefix, invoiceTerms
    const savedSettings = await api('/api/settings', {
      method: 'PUT',
      token: superAdminToken,
      body: {
        secondaryPhone: '+256772000999',
        timezone: 'Africa/Nairobi',
        dateFormat: 'YYYY-MM-DD',
        trackingPrefix: 'BNZ',
        invoiceTerms: 'Net 14 days from invoice date.',
      },
    });
    assert.equal(savedSettings.status, 200);
    assert.equal(savedSettings.data.secondaryPhone, '+256772000999');
    assert.equal(savedSettings.data.timezone, 'Africa/Nairobi');
    assert.equal(savedSettings.data.dateFormat, 'YYYY-MM-DD');
    assert.equal(savedSettings.data.trackingPrefix, 'BNZ');
    assert.equal(savedSettings.data.invoiceTerms, 'Net 14 days from invoice date.');

    const fetchedSettings = await api('/api/settings', { token: opsToken });
    assert.equal(fetchedSettings.status, 200);
    assert.equal(fetchedSettings.data.secondaryPhone, '+256772000999');
    assert.equal(fetchedSettings.data.trackingPrefix, 'BNZ');
  });

  it('prevents cross-shipment IDORs, inactive fleet dispatch, invalid quote states, and expense/payable corruption', async () => {
    // 1. Cross-shipment customsCaseId / shipmentLegId on document upload & photoDocumentId on POD
    const detailA = await api(`/api/shipments/${shipmentAId}`, { token: opsToken });
    assert.equal(detailA.status, 200);
    const customsCaseA = detailA.data.customsCases[0].id as string;

    const docFormA = new FormData();
    docFormA.append('docType', 'CARGO_PHOTO');
    docFormA.append('title', 'Shipment A Proof Image');
    docFormA.append('file', new Blob([Buffer.from('%PDF-1.4 shipment-a')], { type: 'application/pdf' }), 'doc-a.pdf');
    const docUploadA = await fetch(`${baseUrl}/api/shipments/${shipmentAId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsToken}` },
      body: docFormA,
    });
    assert.equal(docUploadA.status, 201);
    const docA = (await docUploadA.json()) as { id: string };
    const docAId = docA.id;

    const auditShipment = await api('/api/shipments', {
      method: 'POST',
      token: opsToken,
      body: {
        customerId: customerAId,
        shipmentMode: 'ROAD',
        cargoScope: 'CROSS_BORDER',
        cargoDescription: 'Audit Electronics Consignment',
        originCountry: 'Kenya',
        originCity: 'Mombasa',
        destCountry: 'Uganda',
        destCity: 'Kampala',
        agreedCustomerRevenue: 4000000,
        currency: 'UGX',
      },
    });
    assert.equal(auditShipment.status, 201);
    const auditShipmentId = auditShipment.data.id as string;

    const badDocForm = new FormData();
    badDocForm.append('docType', 'BILL_OF_LADING');
    badDocForm.append('title', 'Cross Shipment Tamper');
    badDocForm.append('customsCaseId', customsCaseA);
    badDocForm.append('file', new Blob([Buffer.from('%PDF-1.4 cross')], { type: 'application/pdf' }), 'cross.pdf');

    const badDocRes = await fetch(`${baseUrl}/api/shipments/${auditShipmentId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsToken}` },
      body: badDocForm,
    });
    assert.equal(badDocRes.status, 422);

    const badPodRes = await api(`/api/shipments/${auditShipmentId}/deliver`, {
      method: 'POST',
      token: opsToken,
      body: {
        recipientName: 'Tamper Receiver',
        photoDocumentId: docAId,
      },
    });
    assert.equal(badPodRes.status, 422);

    // 2. Customer cannot accept unpriced REQUESTED quotation; zero-total invoice rejected
    const unpricedQuote = await api('/api/procurement/quotations', {
      method: 'POST',
      token: customerAToken,
      body: {
        shipmentMode: 'ROAD',
        originCity: 'Mombasa',
        originCountry: 'Kenya',
        destCity: 'Kampala',
        destCountry: 'Uganda',
        cargoDescription: 'Unpriced Sample Quote',
      },
    });
    assert.equal(unpricedQuote.status, 201);

    const badAccept = await api(`/api/procurement/quotations/${unpricedQuote.data.id}`, {
      method: 'PATCH',
      token: customerAToken,
      body: { status: 'ACCEPTED' },
    });
    assert.equal(badAccept.status, 422);

    const zeroInv = await api(`/api/procurement/quotations/${unpricedQuote.data.id}/create-invoice`, {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(zeroInv.status, 422);

    const zeroDirectInv = await api('/api/finance/customer-invoices', {
      method: 'POST',
      token: superAdminToken,
      body: {
        shipmentId: auditShipmentId,
        customerId: customerAId,
        currency: 'UGX',
        invoiceDate: '2026-04-05',
        items: [{ description: 'Zero line', quantity: 1, unitPrice: 0 }],
      },
    });
    assert.equal(zeroDirectInv.status, 422);

    // 3. Out-of-service vehicle & inactive driver cannot be dispatched
    const oosVehicle = await api('/api/vehicles', {
      method: 'POST',
      token: opsToken,
      body: {
        transporterId: transporter1Id,
        registrationNo: 'UAZ 999X',
        type: 'TRUCK',
        capacityTonnes: 30,
        status: 'OUT_OF_SERVICE',
      },
    });
    assert.equal(oosVehicle.status, 201);

    const badTransport = await api(`/api/shipments/${auditShipmentId}/transport`, {
      method: 'PATCH',
      token: opsToken,
      body: {
        transporterId: transporter1Id,
        vehicleId: oosVehicle.data.id,
      },
    });
    assert.equal(badTransport.status, 422);

    const inactiveDriver = await api('/api/drivers', {
      method: 'POST',
      token: opsToken,
      body: {
        transporterId: transporter1Id,
        name: 'Inactive Audit Driver',
        phone: '+256771000222',
        licenseNo: 'UG-INACT-99',
        status: 'INACTIVE',
      },
    });
    assert.equal(inactiveDriver.status, 201);

    const badDriverDispatch = await api(`/api/shipments/${auditShipmentId}/transport`, {
      method: 'PATCH',
      token: opsToken,
      body: {
        transporterId: transporter1Id,
        driverId: inactiveDriver.data.id,
      },
    });
    assert.equal(badDriverDispatch.status, 422);

    // Public browsing never issues an authenticated session
    const publicSessionRes = await api('/api/auth/public-session', { method: 'POST' });
    assert.equal(publicSessionRes.status, 410);

    // 4. Direct expense overpayment is rejected rather than silently clamped
    const exp = await api('/api/finance/expenses', {
      method: 'POST',
      token: superAdminToken,
      body: {
        shipmentId: auditShipmentId,
        category: 'BORDER_FEES',
        description: 'Malaba Weighbridge Fee',
        amount: 250000,
        currency: 'UGX',
        expenseDate: '2026-04-05',
      },
    });
    assert.equal(exp.status, 201);

    const overpayExp = await api(`/api/finance/expenses/${exp.data.id}/pay`, {
      method: 'PATCH',
      token: superAdminToken,
      body: {
        paidAmount: 400000,
        paymentMethod: 'CASH',
      },
    });
    assert.equal(overpayExp.status, 422);

    const exactPayExp = await api(`/api/finance/expenses/${exp.data.id}/pay`, {
      method: 'PATCH',
      token: superAdminToken,
      body: {
        paidAmount: 250000,
        paymentMethod: 'CASH',
      },
    });
    assert.equal(exactPayExp.status, 200);
    assert.equal(exactPayExp.data.paymentStatus, 'PAID');

    const secondPayExp = await api(`/api/finance/expenses/${exp.data.id}/pay`, {
      method: 'PATCH',
      token: superAdminToken,
      body: {
        paidAmount: 1000,
        paymentMethod: 'CASH',
      },
    });
    assert.equal(secondPayExp.status, 400);

    // 5. Paid transporter invoice cannot be moved to CANCELLED or DISPUTED
    const tinv = await api('/api/finance/transporter-invoices', {
      method: 'POST',
      token: superAdminToken,
      body: {
        supplierInvoiceNo: 'SUP-AUDIT-001',
        shipmentId: auditShipmentId,
        transporterId: transporter1Id,
        amount: 900000,
        currency: 'UGX',
        invoiceDate: '2026-04-05',
      },
    });
    assert.equal(tinv.status, 201);

    const tpay = await api('/api/finance/transporter-payments', {
      method: 'POST',
      token: superAdminToken,
      body: {
        transporterInvoiceId: tinv.data.id,
        amount: 900000,
        currency: 'UGX',
        paymentMethod: 'BANK_TRANSFER',
        referenceNumber: 'EFT-AUDIT-900',
        paymentDate: '2026-04-05',
      },
    });
    assert.equal(tpay.status, 201);

    const badCancelPaidTinv = await api(`/api/finance/transporter-invoices/${tinv.data.id}/approve`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { status: 'CANCELLED' },
    });
    assert.equal(badCancelPaidTinv.status, 409);

    // 6. Clearing Agent can update assigned customs case, but cannot cancel shipment via /tracking
    const agentLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'annet.clearing@bainz.co.ug', password: 'Cleared!Agent#2026' },
    });
    assert.equal(agentLogin.status, 200);
    const agentToken = agentLogin.data.token as string;

    const assignAgent = await api(`/api/customs/cases/${customsCaseA}`, {
      method: 'PATCH',
      token: opsToken,
      body: { clearingAgentId },
    });
    assert.equal(assignAgent.status, 200);

    const agentUpdateCustoms = await api(`/api/customs/cases/${customsCaseA}`, {
      method: 'PATCH',
      token: agentToken,
      body: { status: 'CLEARED', declarationRef: 'URA-CLEAR-778' },
    });
    assert.equal(agentUpdateCustoms.status, 200);
    assert.equal(agentUpdateCustoms.data.status, 'CLEARED');

    const agentCancelTrack = await api(`/api/shipments/${shipmentAId}/tracking`, {
      method: 'POST',
      token: agentToken,
      body: { status: 'CANCELLED', location: 'Malaba OSBP' },
    });
    assert.equal(agentCancelTrack.status, 403);
  });

  it('hydrates enriched partner/driver account fields, supports self-service profile updates, SSO initial password setup, last-admin guard, and partner profile RBAC', async () => {
    // 1. Enriched /api/auth/me across Customer, Transporter Admin, Clearing Agent, and Driver
    const custMe = await api('/api/auth/me', { token: customerAToken });
    assert.equal(custMe.status, 200);
    assert.equal(custMe.data.hasLocalPassword, true);
    assert.ok(custMe.data.customerCode);
    assert.ok(custMe.data.customerName);

    const trnMe = await api('/api/auth/me', { token: transporter1Token });
    assert.equal(trnMe.status, 200);
    assert.equal(trnMe.data.hasLocalPassword, true);
    assert.equal(trnMe.data.transporterVerificationStatus, 'VERIFIED');
    assert.ok(trnMe.data.transporterName);

    const agentLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'annet.clearing@bainz.co.ug', password: 'Cleared!Agent#2026' },
    });
    assert.equal(agentLogin.status, 200);
    const agentToken = agentLogin.data.token as string;
    const agentMe = await api('/api/auth/me', { token: agentToken });
    assert.equal(agentMe.status, 200);
    assert.equal(agentMe.data.clearingAgentId, clearingAgentId);
    assert.ok(agentMe.data.clearingAgentName);
    assert.equal(agentMe.data.hasLocalPassword, true);

    const driverUserRes = await api('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'John Driver Account',
        email: 'john.driver.account@bainz.co.ug',
        password: 'Driver!Account#2026',
        role: 'DRIVER',
        phone: '+256772111222',
        transporterId: transporter1Id,
        driverId: t1DriverId,
        mustChangePassword: false,
      },
    });
    assert.equal(driverUserRes.status, 201);
    const driverLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'john.driver.account@bainz.co.ug', password: 'Driver!Account#2026' },
    });
    assert.equal(driverLogin.status, 200);
    const driverToken = driverLogin.data.token as string;
    const driverMe = await api('/api/auth/me', { token: driverToken });
    assert.equal(driverMe.status, 200);
    assert.equal(driverMe.data.driverId, t1DriverId);
    assert.ok(driverMe.data.driverProfileName);
    assert.ok(driverMe.data.driverLicenseNo);

    // 2. PATCH /api/auth/me validation & persistence
    const badProfile = await api('/api/auth/me', {
      method: 'PATCH',
      token: driverToken,
      body: { name: 'A', phone: '+256770000000' },
    });
    assert.equal(badProfile.status, 422);

    const updatedProfile = await api('/api/auth/me', {
      method: 'PATCH',
      token: driverToken,
      body: { name: 'John Driver Updated', phone: '+256772999888' },
    });
    assert.equal(updatedProfile.status, 200);
    assert.equal(updatedProfile.data.name, 'John Driver Updated');
    assert.equal(updatedProfile.data.phone, '+256772999888');

    const persistedDriverMe = await api('/api/auth/me', { token: driverToken });
    assert.equal(persistedDriverMe.status, 200);
    assert.equal(persistedDriverMe.data.name, 'John Driver Updated');
    assert.equal(persistedDriverMe.data.phone, '+256772999888');

    // 3. Password change: passworded user requires valid currentPassword; SSO-only user ('!...') can set initial password without currentPassword
    const badPwChange = await api('/api/auth/change-password', {
      method: 'POST',
      token: driverToken,
      body: { currentPassword: 'WrongPassword!123', newPassword: 'Driver!NewPass#2026' },
    });
    assert.equal(badPwChange.status, 400);

    const goodPwChange = await api('/api/auth/change-password', {
      method: 'POST',
      token: driverToken,
      body: { currentPassword: 'Driver!Account#2026', newPassword: 'Driver!NewPass#2026' },
    });
    assert.equal(goodPwChange.status, 200);
    assert.equal(goodPwChange.data.hasLocalPassword, true);

    const { db, newId } = await import('../server/db.ts');
    const { signToken } = await import('../server/utils/security.ts');
    const ssoUserId = newId();
    const ssoEmail = 'sso.only.partner@bainz.co.ug';
    db.prepare(`
      INSERT INTO users (id, supabaseUserId, name, email, password, role, customerId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, ?, 'CUSTOMER', ?, 1, 0, 0)
    `).run(ssoUserId, 'sb-uid-sso-test', 'SSO Partner', ssoEmail, '!supabase-google-testonly', customerAId);
    const ssoToken = signToken({
      sub: ssoUserId,
      email: ssoEmail,
      role: 'CUSTOMER',
      tokenVersion: 0,
      customerId: customerAId,
    });

    const ssoMeBefore = await api('/api/auth/me', { token: ssoToken });
    assert.equal(ssoMeBefore.status, 200);
    assert.equal(ssoMeBefore.data.hasLocalPassword, false);

    const ssoSetPw = await api('/api/auth/change-password', {
      method: 'POST',
      token: ssoToken,
      body: { newPassword: 'Sso!FirstLocal#2026' },
    });
    assert.equal(ssoSetPw.status, 200);
    assert.equal(ssoSetPw.data.hasLocalPassword, true);

    const ssoLocalLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: ssoEmail, password: 'Sso!FirstLocal#2026' },
    });
    assert.equal(ssoLocalLogin.status, 200);
    assert.equal(ssoLocalLogin.data.user.hasLocalPassword, true);

    // 4. Duplicate email on POST /api/users returns 409
    const dupUser = await api('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: 'Duplicate Email User',
        email: 'JOHN.DRIVER.ACCOUNT@bainz.co.ug',
        password: 'Another!Strong#2026',
        role: 'OPERATIONS',
      },
    });
    assert.equal(dupUser.status, 409);

    // 5. Last active SUPER_ADMIN cannot be demoted or deactivated
    const superMe = await api('/api/auth/me', { token: superAdminToken });
    assert.equal(superMe.status, 200);
    const superAdminId = superMe.data.id as string;

    const demoteLastAdmin = await api(`/api/users/${superAdminId}`, {
      method: 'PUT',
      token: superAdminToken,
      body: { role: 'OPERATIONS' },
    });
    assert.equal(demoteLastAdmin.status, 400);

    const deactivateLastAdmin = await api(`/api/users/${superAdminId}`, {
      method: 'PUT',
      token: superAdminToken,
      body: { isActive: false },
    });
    assert.equal(deactivateLastAdmin.status, 400);

    // 6. Clearing agency self-update & RBAC
    const agentUpdateSelf = await api(`/api/clearing-agents/${clearingAgentId}`, {
      method: 'PUT',
      token: agentToken,
      body: {
        contactPerson: 'Annet Namono',
        borderPosts: 'Malaba OSBP, Busia OSBP, Elegu',
        isActive: false,
      },
    });
    assert.equal(agentUpdateSelf.status, 200);
    assert.equal(agentUpdateSelf.data.borderPosts, 'Malaba OSBP, Busia OSBP, Elegu');
    assert.equal(Boolean(agentUpdateSelf.data.isActive), true);

    const customerDeniedAgentUpdate = await api(`/api/clearing-agents/${clearingAgentId}`, {
      method: 'PUT',
      token: customerAToken,
      body: { borderPosts: 'Hack Border' },
    });
    assert.equal(customerDeniedAgentUpdate.status, 403);

    // 7. TRANSPORTER_ADMIN cannot deactivate their own transporter via PUT /api/transporters/:id
    const trnSelfUpdate = await api(`/api/transporters/${transporter1Id}`, {
      method: 'PUT',
      token: transporter1Token,
      body: {
        phone: '+256701555666',
        isActive: false,
      },
    });
    assert.equal(trnSelfUpdate.status, 200);
    assert.equal(trnSelfUpdate.data.phone, '+256701555666');
    assert.equal(Boolean(trnSelfUpdate.data.isActive), true);
  });
});
