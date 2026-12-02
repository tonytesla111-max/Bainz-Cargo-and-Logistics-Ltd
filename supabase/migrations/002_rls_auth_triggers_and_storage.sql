-- Bainz Cargo & Logistics Ltd — RLS Policies, Auth User Sync Trigger, Public Tracking RPC, Realtime & Storage Buckets
-- Run in Supabase Dashboard -> SQL Editor (Part 2 of 2, after 001_bainz_schema.sql)

-- ── 1. ROLE & TENANT CONTEXT HELPERS ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bainz_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u."role"
  FROM public.users u
  WHERE u."supabaseUserId" = auth.uid()
     OR LOWER(u."email") = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.bainz_is_internal()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.bainz_user_role() IN ('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.bainz_customer_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u."customerId"
  FROM public.users u
  WHERE u."supabaseUserId" = auth.uid()
     OR LOWER(u."email") = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.bainz_transporter_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u."transporterId"
  FROM public.users u
  WHERE u."supabaseUserId" = auth.uid()
     OR LOWER(u."email") = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.bainz_driver_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u."driverId"
  FROM public.users u
  WHERE u."supabaseUserId" = auth.uid()
     OR LOWER(u."email") = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.bainz_clearing_agent_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u."clearingAgentId"
  FROM public.users u
  WHERE u."supabaseUserId" = auth.uid()
     OR LOWER(u."email") = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
  LIMIT 1;
$$;

-- ── 2. SUPABASE AUTH SIGNUP TRIGGER (Google OAuth & Email Sign Up) ───────────
CREATE OR REPLACE FUNCTION public.handle_supabase_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
  v_name TEXT;
  v_avatar TEXT;
  v_existing_id TEXT;
  v_user_count INTEGER;
  v_customer_id TEXT;
BEGIN
  v_email := LOWER(COALESCE(NEW.email, ''));
  IF v_email = '' THEN
    RETURN NEW;
  END IF;

  v_name := COALESCE(
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'name',
    SPLIT_PART(v_email, '@', 1)
  );
  v_avatar := NEW.raw_user_meta_data ->> 'avatar_url';

  SELECT "id" INTO v_existing_id FROM public.users WHERE LOWER("email") = v_email LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.users
    SET "supabaseUserId" = NEW.id,
        "avatarUrl" = COALESCE(v_avatar, "avatarUrl"),
        "updatedAt" = NOW()
    WHERE "id" = v_existing_id;
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_user_count FROM public.users WHERE "password" NOT LIKE '!workspace-%';

  IF v_user_count = 0 THEN
    INSERT INTO public.users (
      "id", "supabaseUserId", "name", "email", "password", "role", "avatarUrl", "isActive"
    ) VALUES (
      gen_random_uuid()::text, NEW.id, v_name, v_email, '!supabase-auth', 'SUPER_ADMIN', v_avatar, 1
    );
  ELSE
    v_customer_id := gen_random_uuid()::text;
    INSERT INTO public.customers (
      "id", "companyName", "contactPerson", "email", "country", "billingCurrency"
    ) VALUES (
      v_customer_id, COALESCE(NEW.raw_user_meta_data ->> 'company_name', v_name || ' Logistics'), v_name, v_email, 'Uganda', 'UGX'
    );

    INSERT INTO public.users (
      "id", "supabaseUserId", "name", "email", "password", "role", "customerId", "avatarUrl", "isActive"
    ) VALUES (
      gen_random_uuid()::text, NEW.id, v_name, v_email, '!supabase-auth', 'CUSTOMER', v_customer_id, v_avatar, 1
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_supabase_auth_user();

-- ── 3. ENABLE ROW LEVEL SECURITY ACROSS ALL TABLES ───────────────────────────
ALTER TABLE public.schema_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clearing_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.freight_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_legs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rfq_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customs_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Public Reference Catalogs (routes, goods_types, roles, basic company settings)
DROP POLICY IF EXISTS "Public read company settings" ON public.company_settings;
CREATE POLICY "Public read company settings" ON public.company_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin write company settings" ON public.company_settings;
CREATE POLICY "Admin write company settings" ON public.company_settings FOR ALL USING (public.bainz_user_role() = 'SUPER_ADMIN');

DROP POLICY IF EXISTS "Public read roles" ON public.roles;
CREATE POLICY "Public read roles" ON public.roles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read routes" ON public.routes;
CREATE POLICY "Public read routes" ON public.routes FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read goods_types" ON public.goods_types;
CREATE POLICY "Public read goods_types" ON public.goods_types FOR SELECT USING (true);

-- Users see own profile; internal admins manage all
DROP POLICY IF EXISTS "Users select own or internal" ON public.users;
CREATE POLICY "Users select own or internal" ON public.users FOR SELECT
  USING ("supabaseUserId" = auth.uid() OR public.bainz_is_internal());

-- Customers scoped by organization or internal
DROP POLICY IF EXISTS "Customers read scoped" ON public.customers;
CREATE POLICY "Customers read scoped" ON public.customers FOR SELECT
  USING (public.bainz_is_internal() OR "id" = public.bainz_customer_id());

-- Shipments scoped strictly by role/organization
DROP POLICY IF EXISTS "Shipments read scoped" ON public.shipments;
CREATE POLICY "Shipments read scoped" ON public.shipments FOR SELECT
  USING (
    public.bainz_is_internal()
    OR ("customerId" = public.bainz_customer_id())
    OR EXISTS (SELECT 1 FROM public.shipment_legs l WHERE l."shipmentId" = "shipments"."id" AND l."transporterId" = public.bainz_transporter_id())
    OR EXISTS (SELECT 1 FROM public.shipment_legs l WHERE l."shipmentId" = "shipments"."id" AND l."driverId" = public.bainz_driver_id())
    OR EXISTS (SELECT 1 FROM public.customs_cases cc WHERE cc."shipmentId" = "shipments"."id" AND cc."clearingAgentId" = public.bainz_clearing_agent_id())
  );

DROP POLICY IF EXISTS "Internal manage shipments" ON public.shipments;
CREATE POLICY "Internal manage shipments" ON public.shipments FOR ALL USING (public.bainz_is_internal());

DROP POLICY IF EXISTS "Customer create own bookings" ON public.shipments;
CREATE POLICY "Customer create own bookings" ON public.shipments FOR INSERT
  WITH CHECK ("customerId" = public.bainz_customer_id());

-- Notifications scoped to recipient user
DROP POLICY IF EXISTS "Notifications own user" ON public.notifications;
CREATE POLICY "Notifications own user" ON public.notifications FOR ALL
  USING ("userId" IN (SELECT "id" FROM public.users WHERE "supabaseUserId" = auth.uid()) OR public.bainz_is_internal());

-- Customer invoices & support tickets scoped
DROP POLICY IF EXISTS "Customer invoices scoped" ON public.customer_invoices;
CREATE POLICY "Customer invoices scoped" ON public.customer_invoices FOR SELECT
  USING (public.bainz_is_internal() OR "customerId" = public.bainz_customer_id());

DROP POLICY IF EXISTS "Support tickets scoped" ON public.support_tickets;
CREATE POLICY "Support tickets scoped" ON public.support_tickets FOR ALL
  USING (public.bainz_is_internal() OR "customerId" = public.bainz_customer_id());

-- ── 4. PUBLIC WAYBILL TRACKING RPC ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.public_track_shipment(p_tracking_number TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shipment JSONB;
  v_events JSONB;
BEGIN
  SELECT jsonb_build_object(
    'trackingNumber', s."trackingNumber",
    'shipmentMode', s."shipmentMode",
    'cargoScope', s."cargoScope",
    'originCity', s."originCity",
    'originCountry', s."originCountry",
    'destCity', s."destCity",
    'destCountry', s."destCountry",
    'status', s."status",
    'bookingDate', s."bookingDate",
    'deliveryDeadline', s."deliveryDeadline",
    'actualDelivery', s."actualDelivery"
  )
  INTO v_shipment
  FROM public.shipments s
  WHERE UPPER(s."trackingNumber") = UPPER(TRIM(p_tracking_number))
  LIMIT 1;

  IF v_shipment IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'status', te."status",
      'location', te."location",
      'city', te."city",
      'country', te."country",
      'latitude', te."latitude",
      'longitude', te."longitude",
      'notes', te."notes",
      'recordedAt', te."recordedAt"
    ) ORDER BY te."recordedAt" DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM public.tracking_events te
  JOIN public.shipments s ON s."id" = te."shipmentId"
  WHERE UPPER(s."trackingNumber") = UPPER(TRIM(p_tracking_number))
    AND te."isPublic" = 1;

  RETURN jsonb_build_object('shipment', v_shipment, 'events', v_events);
END;
$$;

-- ── 5. STORAGE BUCKETS & ACCESS POLICIES ─────────────────────────────────────
INSERT INTO storage.buckets ("id", "name", "public", "file_size_limit", "allowed_mime_types")
VALUES
  ('shipment-documents', 'shipment-documents', false, 15728640, ARRAY['application/pdf','image/jpeg','image/png','image/webp']),
  ('transporter-documents', 'transporter-documents', false, 10485760, ARRAY['application/pdf','image/jpeg','image/png','image/webp']),
  ('pod-deliveries', 'pod-deliveries', false, 10485760, ARRAY['image/png','image/jpeg','image/webp']),
  ('company-logos', 'company-logos', true, 2097152, ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT ("id") DO UPDATE SET
  "public" = EXCLUDED."public",
  "file_size_limit" = EXCLUDED."file_size_limit",
  "allowed_mime_types" = EXCLUDED."allowed_mime_types";

DROP POLICY IF EXISTS "Public read company logos" ON storage.objects;
CREATE POLICY "Public read company logos" ON storage.objects FOR SELECT
  USING (bucket_id = 'company-logos');

DROP POLICY IF EXISTS "Internal staff manage storage objects" ON storage.objects;
CREATE POLICY "Internal staff manage storage objects" ON storage.objects FOR ALL
  USING (
    bucket_id IN ('shipment-documents', 'transporter-documents', 'pod-deliveries', 'company-logos')
    AND public.bainz_is_internal()
  );

-- ── 6. SUPABASE REALTIME PUBLICATIONS ────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.shipments; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.tracking_events; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.gps_locations; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.customs_cases; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.support_tickets; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
