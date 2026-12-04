-- Bainz Cargo & Logistics Ltd — Complete RLS, Storage & Schema Parity Migration
-- Safe and idempotent additive SQL for PostgreSQL

-- ── 1. SCHEMA PARITY COLUMNS & INDEXES ───────────────────────────────────────
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS "lockedUntil" TEXT;

ALTER TABLE public.transporter_documents ADD COLUMN IF NOT EXISTS "storageBucket" TEXT;
ALTER TABLE public.transporter_documents ADD COLUMN IF NOT EXISTS "storagePath" TEXT;
ALTER TABLE public.shipment_documents ADD COLUMN IF NOT EXISTS "storageBucket" TEXT;
ALTER TABLE public.shipment_documents ADD COLUMN IF NOT EXISTS "storagePath" TEXT;
ALTER TABLE public.delivery_confirmations ADD COLUMN IF NOT EXISTS "signatureStoragePath" TEXT;

CREATE INDEX IF NOT EXISTS idx_shipments_customer_pg ON public.shipments("customerId");
CREATE INDEX IF NOT EXISTS idx_shipments_status_pg ON public.shipments("status");
CREATE INDEX IF NOT EXISTS idx_shipment_legs_shipment_pg ON public.shipment_legs("shipmentId");
CREATE INDEX IF NOT EXISTS idx_customs_cases_shipment_pg ON public.customs_cases("shipmentId");
CREATE INDEX IF NOT EXISTS idx_invoices_customer_pg ON public.customer_invoices("customerId");
CREATE INDEX IF NOT EXISTS idx_payments_invoice_pg ON public.customer_payments("invoiceId");

-- ── 2. COMPLETE SCOPED RLS POLICIES ACROSS CORE TABLES ───────────────────────
DROP POLICY IF EXISTS "Shipment legs scoped" ON public.shipment_legs;
CREATE POLICY "Shipment legs scoped" ON public.shipment_legs FOR SELECT
  USING (
    public.bainz_is_internal()
    OR "transporterId" = public.bainz_transporter_id()
    OR "driverId" = public.bainz_driver_id()
    OR EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s."id" = "shipment_legs"."shipmentId" AND s."customerId" = public.bainz_customer_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage shipment legs" ON public.shipment_legs;
CREATE POLICY "Internal manage shipment legs" ON public.shipment_legs FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Shipment documents scoped" ON public.shipment_documents;
CREATE POLICY "Shipment documents scoped" ON public.shipment_documents FOR SELECT
  USING (
    public.bainz_is_internal()
    OR (
      "isCustomerVisible" = 1
      AND EXISTS (
        SELECT 1 FROM public.shipments s
        WHERE s."id" = "shipment_documents"."shipmentId" AND s."customerId" = public.bainz_customer_id()
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.customs_cases cc
      WHERE cc."shipmentId" = "shipment_documents"."shipmentId" AND cc."clearingAgentId" = public.bainz_clearing_agent_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage shipment documents" ON public.shipment_documents;
CREATE POLICY "Internal manage shipment documents" ON public.shipment_documents FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Delivery confirmations scoped" ON public.delivery_confirmations;
CREATE POLICY "Delivery confirmations scoped" ON public.delivery_confirmations FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s."id" = "delivery_confirmations"."shipmentId" AND s."customerId" = public.bainz_customer_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.shipment_legs l
      WHERE l."shipmentId" = "delivery_confirmations"."shipmentId"
        AND (l."transporterId" = public.bainz_transporter_id() OR l."driverId" = public.bainz_driver_id())
    )
  );
DROP POLICY IF EXISTS "Internal manage delivery confirmations" ON public.delivery_confirmations;
CREATE POLICY "Internal manage delivery confirmations" ON public.delivery_confirmations FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Customs cases scoped" ON public.customs_cases;
CREATE POLICY "Customs cases scoped" ON public.customs_cases FOR SELECT
  USING (
    public.bainz_is_internal()
    OR "clearingAgentId" = public.bainz_clearing_agent_id()
    OR EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s."id" = "customs_cases"."shipmentId" AND s."customerId" = public.bainz_customer_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage customs cases" ON public.customs_cases;
CREATE POLICY "Internal manage customs cases" ON public.customs_cases FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Transporters read scoped" ON public.transporters;
CREATE POLICY "Transporters read scoped" ON public.transporters FOR SELECT
  USING (public.bainz_is_internal() OR "id" = public.bainz_transporter_id());

DROP POLICY IF EXISTS "Drivers read scoped" ON public.drivers;
CREATE POLICY "Drivers read scoped" ON public.drivers FOR SELECT
  USING (
    public.bainz_is_internal()
    OR "id" = public.bainz_driver_id()
    OR "transporterId" = public.bainz_transporter_id()
  );

DROP POLICY IF EXISTS "Vehicles read scoped" ON public.vehicles;
CREATE POLICY "Vehicles read scoped" ON public.vehicles FOR SELECT
  USING (public.bainz_is_internal() OR "transporterId" = public.bainz_transporter_id());

DROP POLICY IF EXISTS "Customer quotations scoped" ON public.customer_quotations;
CREATE POLICY "Customer quotations scoped" ON public.customer_quotations FOR SELECT
  USING (public.bainz_is_internal() OR "customerId" = public.bainz_customer_id());

DROP POLICY IF EXISTS "Customer payments scoped" ON public.customer_payments;
CREATE POLICY "Customer payments scoped" ON public.customer_payments FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.customer_invoices ci
      WHERE ci."id" = "customer_payments"."invoiceId" AND ci."customerId" = public.bainz_customer_id()
    )
  );

DROP POLICY IF EXISTS "Credit notes scoped" ON public.credit_notes;
CREATE POLICY "Credit notes scoped" ON public.credit_notes FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.customer_invoices ci
      WHERE ci."id" = "credit_notes"."invoiceId" AND ci."customerId" = public.bainz_customer_id()
    )
  );

DROP POLICY IF EXISTS "Transporter assignments scoped" ON public.transporter_assignments;
CREATE POLICY "Transporter assignments scoped" ON public.transporter_assignments FOR SELECT
  USING (
    public.bainz_is_internal()
    OR "transporterId" = public.bainz_transporter_id()
    OR "driverId" = public.bainz_driver_id()
  );

DROP POLICY IF EXISTS "Clearing agents read scoped" ON public.clearing_agents;
CREATE POLICY "Clearing agents read scoped" ON public.clearing_agents FOR SELECT
  USING (public.bainz_is_internal() OR "id" = public.bainz_clearing_agent_id());
DROP POLICY IF EXISTS "Internal manage clearing agents" ON public.clearing_agents;
CREATE POLICY "Internal manage clearing agents" ON public.clearing_agents FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Freight rates read internal or customer" ON public.freight_rates;
CREATE POLICY "Freight rates read internal or customer" ON public.freight_rates FOR SELECT
  USING (public.bainz_is_internal() OR public.bainz_customer_id() IS NOT NULL);
DROP POLICY IF EXISTS "Internal manage freight rates" ON public.freight_rates;
CREATE POLICY "Internal manage freight rates" ON public.freight_rates FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Transporter documents scoped" ON public.transporter_documents;
CREATE POLICY "Transporter documents scoped" ON public.transporter_documents FOR SELECT
  USING (public.bainz_is_internal() OR "transporterId" = public.bainz_transporter_id());
DROP POLICY IF EXISTS "Internal manage transporter documents" ON public.transporter_documents;
CREATE POLICY "Internal manage transporter documents" ON public.transporter_documents FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Shipment items scoped" ON public.shipment_items;
CREATE POLICY "Shipment items scoped" ON public.shipment_items FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s."id" = "shipment_items"."shipmentId" AND s."customerId" = public.bainz_customer_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.shipment_legs l
      WHERE l."shipmentId" = "shipment_items"."shipmentId"
        AND (l."transporterId" = public.bainz_transporter_id() OR l."driverId" = public.bainz_driver_id())
    )
    OR EXISTS (
      SELECT 1 FROM public.customs_cases cc
      WHERE cc."shipmentId" = "shipment_items"."shipmentId" AND cc."clearingAgentId" = public.bainz_clearing_agent_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage shipment items" ON public.shipment_items;
CREATE POLICY "Internal manage shipment items" ON public.shipment_items FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Tracking events scoped" ON public.tracking_events;
CREATE POLICY "Tracking events scoped" ON public.tracking_events FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s."id" = "tracking_events"."shipmentId" AND s."customerId" = public.bainz_customer_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.shipment_legs l
      WHERE l."shipmentId" = "tracking_events"."shipmentId"
        AND (l."transporterId" = public.bainz_transporter_id() OR l."driverId" = public.bainz_driver_id())
    )
    OR EXISTS (
      SELECT 1 FROM public.customs_cases cc
      WHERE cc."shipmentId" = "tracking_events"."shipmentId" AND cc."clearingAgentId" = public.bainz_clearing_agent_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage tracking events" ON public.tracking_events;
CREATE POLICY "Internal manage tracking events" ON public.tracking_events FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "GPS locations scoped" ON public.gps_locations;
CREATE POLICY "GPS locations scoped" ON public.gps_locations FOR SELECT
  USING (
    public.bainz_is_internal()
    OR "driverId" = public.bainz_driver_id()
    OR EXISTS (
      SELECT 1 FROM public.shipment_legs l
      WHERE l."shipmentId" = "gps_locations"."shipmentId" AND l."transporterId" = public.bainz_transporter_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage GPS locations" ON public.gps_locations;
CREATE POLICY "Internal manage GPS locations" ON public.gps_locations FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "RFQs scoped" ON public.rfqs;
CREATE POLICY "RFQs scoped" ON public.rfqs FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.rfq_invitations ri
      WHERE ri."rfqId" = "rfqs"."id" AND ri."transporterId" = public.bainz_transporter_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage RFQs" ON public.rfqs;
CREATE POLICY "Internal manage RFQs" ON public.rfqs FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "RFQ invitations scoped" ON public.rfq_invitations;
CREATE POLICY "RFQ invitations scoped" ON public.rfq_invitations FOR SELECT
  USING (public.bainz_is_internal() OR "transporterId" = public.bainz_transporter_id());
DROP POLICY IF EXISTS "Internal manage RFQ invitations" ON public.rfq_invitations;
CREATE POLICY "Internal manage RFQ invitations" ON public.rfq_invitations FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Transporter bids scoped" ON public.transporter_bids;
CREATE POLICY "Transporter bids scoped" ON public.transporter_bids FOR SELECT
  USING (public.bainz_is_internal() OR "transporterId" = public.bainz_transporter_id());
DROP POLICY IF EXISTS "Internal manage transporter bids" ON public.transporter_bids;
CREATE POLICY "Internal manage transporter bids" ON public.transporter_bids FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Customer invoice items scoped" ON public.customer_invoice_items;
CREATE POLICY "Customer invoice items scoped" ON public.customer_invoice_items FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.customer_invoices ci
      WHERE ci."id" = "customer_invoice_items"."invoiceId" AND ci."customerId" = public.bainz_customer_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage customer invoice items" ON public.customer_invoice_items;
CREATE POLICY "Internal manage customer invoice items" ON public.customer_invoice_items FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Transporter invoices scoped" ON public.transporter_invoices;
CREATE POLICY "Transporter invoices scoped" ON public.transporter_invoices FOR SELECT
  USING (public.bainz_is_internal() OR "transporterId" = public.bainz_transporter_id());
DROP POLICY IF EXISTS "Internal manage transporter invoices" ON public.transporter_invoices;
CREATE POLICY "Internal manage transporter invoices" ON public.transporter_invoices FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Transporter payments scoped" ON public.transporter_payments;
CREATE POLICY "Transporter payments scoped" ON public.transporter_payments FOR SELECT
  USING (
    public.bainz_is_internal()
    OR EXISTS (
      SELECT 1 FROM public.transporter_invoices ti
      WHERE ti."id" = "transporter_payments"."transporterInvoiceId" AND ti."transporterId" = public.bainz_transporter_id()
    )
  );
DROP POLICY IF EXISTS "Internal manage transporter payments" ON public.transporter_payments;
CREATE POLICY "Internal manage transporter payments" ON public.transporter_payments FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Shipment expenses internal only" ON public.shipment_expenses;
CREATE POLICY "Shipment expenses internal only" ON public.shipment_expenses FOR ALL
  USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Audit logs admin read only" ON public.audit_logs;
CREATE POLICY "Audit logs admin read only" ON public.audit_logs FOR SELECT
  USING (public.bainz_user_role() IN ('SUPER_ADMIN', 'MANAGEMENT'));

DROP POLICY IF EXISTS "Schema meta internal read" ON public.schema_meta;
CREATE POLICY "Schema meta internal read" ON public.schema_meta FOR SELECT
  USING (public.bainz_is_internal());
