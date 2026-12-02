import type { DatabaseSync } from 'node:sqlite';

interface Migration {
  version: number;
  name: string;
  disableForeignKeys?: boolean;
  up: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_quickpay_schema',
    up: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        password_hash TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'pending_claim')),
        is_platform_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_platform_admin IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS organisations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        legal_name TEXT NOT NULL,
        industry TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'IN',
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS merchants (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        merchant_code TEXT NOT NULL UNIQUE,
        business_type TEXT NOT NULL,
        website_url TEXT NOT NULL DEFAULT '',
        settlement_currency TEXT NOT NULL DEFAULT 'INR',
        onboarding_status TEXT NOT NULL DEFAULT 'sandbox_active' CHECK (onboarding_status IN ('pending_review', 'sandbox_active', 'suspended')),
        sandbox_enabled INTEGER NOT NULL DEFAULT 1 CHECK (sandbox_enabled IN (0, 1)),
        support_email TEXT NOT NULL DEFAULT '',
        webhook_url TEXT NOT NULL DEFAULT '',
        webhook_secret TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE CHECK (code IN ('super_admin', 'ops_admin', 'merchant_admin', 'merchant_analyst', 'developer')),
        name TEXT NOT NULL,
        scope TEXT NOT NULL CHECK (scope IN ('platform', 'merchant')),
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        PRIMARY KEY (role_id, permission_id)
      );

      CREATE TABLE IF NOT EXISTS merchant_users (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_code TEXT NOT NULL REFERENCES roles(code),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        created_at TEXT NOT NULL,
        UNIQUE (merchant_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS payment_providers (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE CHECK (code IN ('payu', 'razorpay', 'cashfree', 'stripe')),
        display_name TEXT NOT NULL,
        category TEXT NOT NULL,
        adapter_status TEXT NOT NULL,
        supported_methods_json TEXT NOT NULL,
        supported_currencies_json TEXT NOT NULL,
        base_fee_bps INTEGER NOT NULL CHECK (base_fee_bps >= 0),
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_configurations (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        display_label TEXT NOT NULL,
        priority_rank INTEGER NOT NULL CHECK (priority_rank >= 1),
        is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
        health_status TEXT NOT NULL DEFAULT 'operational' CHECK (health_status IN ('operational', 'degraded', 'down')),
        sandbox_mode INTEGER NOT NULL DEFAULT 1 CHECK (sandbox_mode IN (0, 1)),
        fee_bps INTEGER NOT NULL CHECK (fee_bps >= 0),
        avg_latency_ms INTEGER NOT NULL DEFAULT 220 CHECK (avg_latency_ms >= 0),
        simulated_success_rate REAL NOT NULL DEFAULT 98.5 CHECK (simulated_success_rate >= 0 AND simulated_success_rate <= 100),
        config_meta_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL,
        UNIQUE (merchant_id, provider_code)
      );

      CREATE TABLE IF NOT EXISTS routing_rules (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        priority_order INTEGER NOT NULL CHECK (priority_order >= 1),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        payment_methods_json TEXT NOT NULL,
        min_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (min_amount_minor >= 0),
        max_amount_minor INTEGER NOT NULL DEFAULT 100000000 CHECK (max_amount_minor >= min_amount_minor),
        target_provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        fallback_provider_code TEXT REFERENCES payment_providers(code),
        preference_mode TEXT NOT NULL DEFAULT 'priority' CHECK (preference_mode IN ('priority', 'cost', 'performance')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payment_intents (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        currency TEXT NOT NULL,
        payment_method TEXT NOT NULL CHECK (payment_method IN ('upi', 'card', 'netbanking', 'wallet')),
        customer_ref TEXT NOT NULL,
        customer_email TEXT NOT NULL DEFAULT '',
        order_ref TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK (status IN ('created', 'processing', 'succeeded', 'failed', 'refunded', 'partially_refunded')),
        selected_provider_code TEXT REFERENCES payment_providers(code),
        routing_reason_json TEXT NOT NULL DEFAULT '{}',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (merchant_id, idempotency_key)
      );

      CREATE TABLE IF NOT EXISTS payment_attempts (
        id TEXT PRIMARY KEY,
        payment_intent_id TEXT NOT NULL REFERENCES payment_intents(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        status TEXT NOT NULL CHECK (status IN ('initiated', 'succeeded', 'failed')),
        provider_ref TEXT NOT NULL,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        routing_decision TEXT NOT NULL,
        error_code TEXT,
        error_message TEXT,
        request_payload_json TEXT NOT NULL DEFAULT '{}',
        response_payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        payment_intent_id TEXT NOT NULL UNIQUE REFERENCES payment_intents(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        payment_method TEXT NOT NULL CHECK (payment_method IN ('upi', 'card', 'netbanking', 'wallet')),
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        currency TEXT NOT NULL,
        fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
        net_amount_minor INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
        provider_txn_id TEXT NOT NULL,
        customer_ref TEXT NOT NULL,
        order_ref TEXT NOT NULL,
        routing_explanation TEXT NOT NULL,
        is_demo_data INTEGER NOT NULL DEFAULT 0 CHECK (is_demo_data IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS refunds (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        currency TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('processing', 'succeeded', 'failed')),
        provider_refund_id TEXT NOT NULL,
        initiated_by_user_id TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settlements (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        settlement_ref TEXT NOT NULL UNIQUE,
        gross_amount_minor INTEGER NOT NULL CHECK (gross_amount_minor >= 0),
        fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
        refund_deduction_minor INTEGER NOT NULL DEFAULT 0 CHECK (refund_deduction_minor >= 0),
        net_amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        txn_count INTEGER NOT NULL CHECK (txn_count >= 0),
        status TEXT NOT NULL CHECK (status IN ('scheduled', 'processing', 'settled')),
        settlement_date TEXT NOT NULL,
        utr_ref TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reconciliation_records (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        settlement_id TEXT REFERENCES settlements(id) ON DELETE SET NULL,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        expected_amount_minor INTEGER NOT NULL,
        settled_amount_minor INTEGER NOT NULL,
        variance_minor INTEGER NOT NULL,
        match_status TEXT NOT NULL CHECK (match_status IN ('matched', 'variance', 'pending', 'disputed')),
        notes TEXT NOT NULL DEFAULT '',
        reconciled_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_events (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('platform_outbound', 'provider_inbound')),
        provider_code TEXT REFERENCES payment_providers(code),
        target_url TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        signature_header TEXT NOT NULL,
        delivery_status TEXT NOT NULL CHECK (delivery_status IN ('delivered', 'pending', 'failed', 'verified')),
        http_status INTEGER NOT NULL DEFAULT 200,
        attempt_count INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        delivered_at TEXT
      );

      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        key_prefix TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox')),
        scopes_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
        last_used_at TEXT,
        created_by_user_id TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_email TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        merchant_id TEXT REFERENCES merchants(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_code TEXT NOT NULL REFERENCES roles(code),
        merchant_id TEXT REFERENCES merchants(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS early_access_requests (
        id TEXT PRIMARY KEY,
        company_name TEXT NOT NULL,
        contact_name TEXT NOT NULL,
        work_email TEXT NOT NULL,
        business_segment TEXT NOT NULL,
        monthly_volume_band TEXT NOT NULL,
        current_providers TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'submitted',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contact_inquiries (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        work_email TEXT NOT NULL,
        company_name TEXT NOT NULL,
        topic TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS support_tickets (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        subject TEXT NOT NULL,
        category TEXT NOT NULL,
        priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_merchants_org ON merchants(organisation_id);
      CREATE INDEX IF NOT EXISTS idx_merchant_users_user ON merchant_users(user_id);
      CREATE INDEX IF NOT EXISTS idx_provider_cfg_merchant ON provider_configurations(merchant_id);
      CREATE INDEX IF NOT EXISTS idx_routing_rules_merchant ON routing_rules(merchant_id, priority_order);
      CREATE INDEX IF NOT EXISTS idx_intents_merchant_created ON payment_intents(merchant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_attempts_intent ON payment_attempts(payment_intent_id);
      CREATE INDEX IF NOT EXISTS idx_txns_merchant_created ON transactions(merchant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_txns_status ON transactions(merchant_id, status);
      CREATE INDEX IF NOT EXISTS idx_refunds_merchant ON refunds(merchant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_settlements_merchant ON settlements(merchant_id, settlement_date DESC);
      CREATE INDEX IF NOT EXISTS idx_recon_merchant ON reconciliation_records(merchant_id, match_status);
      CREATE INDEX IF NOT EXISTS idx_webhooks_merchant ON webhook_events(merchant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_apikeys_merchant ON api_keys(merchant_id, status);
      CREATE INDEX IF NOT EXISTS idx_audit_merchant_created ON audit_logs(merchant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    `,
  },
  {
    version: 2,
    name: '002_complete_fintech_operating_platform',
    disableForeignKeys: true,
    up: `
      -- Widen roles table to support all 12 platform roles + 6 merchant roles
      CREATE TABLE roles_v2 (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        scope TEXT NOT NULL CHECK (scope IN ('platform', 'merchant')),
        description TEXT NOT NULL
      );
      INSERT INTO roles_v2 SELECT id, code, name, scope, description FROM roles;
      DROP TABLE roles;
      ALTER TABLE roles_v2 RENAME TO roles;

      -- Widen payment_providers table to allow Paytm + custom admin providers
      CREATE TABLE payment_providers_v2 (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        category TEXT NOT NULL,
        adapter_status TEXT NOT NULL,
        supported_methods_json TEXT NOT NULL,
        supported_currencies_json TEXT NOT NULL,
        base_fee_bps INTEGER NOT NULL CHECK (base_fee_bps >= 0),
        description TEXT NOT NULL
      );
      INSERT INTO payment_providers_v2 SELECT * FROM payment_providers;
      DROP TABLE payment_providers;
      ALTER TABLE payment_providers_v2 RENAME TO payment_providers;

      -- Widen settlements table for comprehensive settlement tracking
      CREATE TABLE settlements_v2 (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        settlement_ref TEXT NOT NULL UNIQUE,
        gross_amount_minor INTEGER NOT NULL CHECK (gross_amount_minor >= 0),
        fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
        tax_on_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_on_fee_minor >= 0),
        refund_deduction_minor INTEGER NOT NULL DEFAULT 0 CHECK (refund_deduction_minor >= 0),
        chargeback_deduction_minor INTEGER NOT NULL DEFAULT 0 CHECK (chargeback_deduction_minor >= 0),
        net_amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        txn_count INTEGER NOT NULL CHECK (txn_count >= 0),
        status TEXT NOT NULL CHECK (status IN ('expected', 'scheduled', 'processing', 'partially_settled', 'settled', 'delayed', 'failed', 'under_investigation')),
        settlement_date TEXT NOT NULL,
        expected_settlement_date TEXT NOT NULL DEFAULT '',
        actual_settlement_date TEXT,
        utr_ref TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO settlements_v2
        (id, merchant_id, provider_code, settlement_ref, gross_amount_minor, fee_minor, tax_on_fee_minor, refund_deduction_minor, chargeback_deduction_minor, net_amount_minor, currency, txn_count, status, settlement_date, expected_settlement_date, actual_settlement_date, utr_ref, created_at)
      SELECT id, merchant_id, provider_code, settlement_ref, gross_amount_minor, fee_minor, 0, refund_deduction_minor, 0, net_amount_minor, currency, txn_count, status, settlement_date, settlement_date, CASE WHEN status = 'settled' THEN settlement_date ELSE NULL END, utr_ref, created_at
      FROM settlements;
      DROP TABLE settlements;
      ALTER TABLE settlements_v2 RENAME TO settlements;
      CREATE INDEX IF NOT EXISTS idx_settlements_merchant ON settlements(merchant_id, settlement_date DESC);

      -- Extend users and transactions and refunds
      ALTER TABLE users ADD COLUMN platform_role TEXT;
      ALTER TABLE transactions ADD COLUMN failure_category TEXT;
      ALTER TABLE transactions ADD COLUMN provider_response_code TEXT;
      ALTER TABLE transactions ADD COLUMN provider_response_desc TEXT;
      ALTER TABLE refunds ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';
      ALTER TABLE refunds ADD COLUMN completed_at TEXT;

      -- 1. Merchant CRM & Leads (19 stages)
      CREATE TABLE IF NOT EXISTS merchant_leads (
        id TEXT PRIMARY KEY,
        legal_entity_name TEXT NOT NULL,
        brand_name TEXT NOT NULL,
        website_url TEXT NOT NULL DEFAULT '',
        industry TEXT NOT NULL DEFAULT 'D2C & E-Commerce',
        business_category TEXT NOT NULL DEFAULT '',
        entity_type TEXT NOT NULL DEFAULT 'Private Limited',
        registered_address TEXT NOT NULL DEFAULT '',
        operating_address TEXT NOT NULL DEFAULT '',
        registered_state TEXT NOT NULL DEFAULT '',
        gstin TEXT NOT NULL DEFAULT '',
        pan TEXT NOT NULL DEFAULT '',
        cin_llpin TEXT NOT NULL DEFAULT '',
        contact_person TEXT NOT NULL,
        designation TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL,
        mobile TEXT NOT NULL DEFAULT '',
        expected_monthly_gmv_minor INTEGER NOT NULL DEFAULT 0,
        current_gateway TEXT NOT NULL DEFAULT '',
        current_success_rate REAL,
        avg_ticket_size_minor INTEGER NOT NULL DEFAULT 0,
        expected_txn_volume INTEGER NOT NULL DEFAULT 0,
        payment_methods_required_json TEXT NOT NULL DEFAULT '["upi","card"]',
        integration_type TEXT NOT NULL DEFAULT 'API + Checkout',
        stage TEXT NOT NULL DEFAULT 'Lead created',
        assigned_sales_manager TEXT NOT NULL DEFAULT '',
        onboarding_owner TEXT NOT NULL DEFAULT '',
        lead_source TEXT NOT NULL DEFAULT 'Inbound / Founder DB',
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'strategic')),
        expected_closure_date TEXT NOT NULL DEFAULT '',
        next_follow_up_date TEXT NOT NULL DEFAULT '',
        internal_remarks TEXT NOT NULL DEFAULT '',
        linked_merchant_id TEXT REFERENCES merchants(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS lead_activities (
        id TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL REFERENCES merchant_leads(id) ON DELETE CASCADE,
        activity_type TEXT NOT NULL CHECK (activity_type IN ('call', 'meeting', 'email', 'proposal', 'note', 'stage_change')),
        summary TEXT NOT NULL,
        actor_email TEXT NOT NULL,
        next_reminder_date TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sales_targets (
        id TEXT PRIMARY KEY,
        owner_email TEXT NOT NULL,
        owner_name TEXT NOT NULL,
        period_label TEXT NOT NULL,
        target_merchants INTEGER NOT NULL DEFAULT 10,
        target_gmv_minor INTEGER NOT NULL DEFAULT 1000000000,
        achieved_merchants INTEGER NOT NULL DEFAULT 0,
        achieved_gmv_minor INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      -- 2. Merchant 7-Step Onboarding & KYC Reviews
      CREATE TABLE IF NOT EXISTS merchant_onboarding_apps (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL UNIQUE REFERENCES merchants(id) ON DELETE CASCADE,
        current_step INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'in_review', 'changes_requested', 'approved', 'rejected')),
        legal_entity_name TEXT NOT NULL DEFAULT '',
        brand_name TEXT NOT NULL DEFAULT '',
        constitution TEXT NOT NULL DEFAULT 'Private Limited',
        registered_address TEXT NOT NULL DEFAULT '',
        website_url TEXT NOT NULL DEFAULT '',
        industry_category TEXT NOT NULL DEFAULT '',
        incorporation_date TEXT NOT NULL DEFAULT '',
        gst_status TEXT NOT NULL DEFAULT 'Registered',
        gstin TEXT NOT NULL DEFAULT '',
        pan_masked TEXT NOT NULL DEFAULT '',
        cin_llpin TEXT NOT NULL DEFAULT '',
        rep_name TEXT NOT NULL DEFAULT '',
        rep_designation TEXT NOT NULL DEFAULT '',
        rep_email TEXT NOT NULL DEFAULT '',
        rep_phone TEXT NOT NULL DEFAULT '',
        rep_authorisation_status TEXT NOT NULL DEFAULT 'pending',
        bank_account_holder TEXT NOT NULL DEFAULT '',
        bank_name TEXT NOT NULL DEFAULT '',
        bank_account_encrypted TEXT NOT NULL DEFAULT '',
        bank_account_masked TEXT NOT NULL DEFAULT '',
        bank_account_type TEXT NOT NULL DEFAULT 'Current',
        bank_ifsc TEXT NOT NULL DEFAULT '',
        bank_verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (bank_verification_status IN ('pending', 'verified', 'rejected')),
        risk_classification TEXT NOT NULL DEFAULT 'medium' CHECK (risk_classification IN ('low', 'medium', 'high')),
        risk_checklist_json TEXT NOT NULL DEFAULT '{}',
        activation_checklist_json TEXT NOT NULL DEFAULT '{}',
        submitted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        reviewer_remarks TEXT NOT NULL DEFAULT '',
        approved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kyc_reviews (
        id TEXT PRIMARY KEY,
        onboarding_app_id TEXT NOT NULL REFERENCES merchant_onboarding_apps(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        reviewer_email TEXT NOT NULL,
        decision TEXT NOT NULL CHECK (decision IN ('in_review', 'changes_requested', 'approved', 'rejected')),
        risk_classification TEXT NOT NULL DEFAULT 'medium',
        remarks TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      -- 3. Central Encrypted Document Vault
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        scope TEXT NOT NULL CHECK (scope IN ('merchant_kyc', 'provider_agreement', 'commercial_annexure', 'technical_doc', 'dispute_evidence', 'settlement_report', 'reconciliation_file', 'internal_doc')),
        owner_type TEXT NOT NULL CHECK (owner_type IN ('merchant', 'provider', 'dispute', 'platform')),
        owner_id TEXT NOT NULL,
        doc_type TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
        storage_path TEXT NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        version_number INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('not_submitted', 'submitted', 'under_review', 'accepted', 'rejected', 'reupload_required', 'expired', 'verification_pending')),
        malware_scan_status TEXT NOT NULL DEFAULT 'clean_simulated' CHECK (malware_scan_status IN ('clean_simulated', 'pending', 'flagged')),
        retention_days INTEGER NOT NULL DEFAULT 1825,
        expiry_date TEXT,
        uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        uploaded_by_email TEXT NOT NULL,
        verification_owner_email TEXT,
        review_remarks TEXT NOT NULL DEFAULT '',
        rejection_reason TEXT NOT NULL DEFAULT '',
        reviewed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_download_logs (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_email TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        ip_address TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      -- 4. Provider CRM & Onboarding Profiles + Encrypted Credential Vault + Merchant Mappings
      CREATE TABLE IF NOT EXISTS provider_onboarding_profiles (
        id TEXT PRIMARY KEY,
        provider_code TEXT NOT NULL UNIQUE REFERENCES payment_providers(code) ON DELETE CASCADE,
        legal_name TEXT NOT NULL,
        brand_name TEXT NOT NULL,
        category TEXT NOT NULL,
        website_url TEXT NOT NULL DEFAULT '',
        relationship_owner TEXT NOT NULL DEFAULT '',
        business_contact TEXT NOT NULL DEFAULT '',
        technical_contact TEXT NOT NULL DEFAULT '',
        escalation_contact TEXT NOT NULL DEFAULT '',
        commercial_model TEXT NOT NULL DEFAULT 'Reseller / Orchestration Partner (Proposed)',
        pricing_notes TEXT NOT NULL DEFAULT '',
        settlement_cycle_days INTEGER NOT NULL DEFAULT 2,
        supported_methods_json TEXT NOT NULL DEFAULT '["upi","card","netbanking","wallet"]',
        supported_currencies_json TEXT NOT NULL DEFAULT '["INR"]',
        supported_txn_types_json TEXT NOT NULL DEFAULT '["payment","refund"]',
        refund_supported INTEGER NOT NULL DEFAULT 1,
        webhook_supported INTEGER NOT NULL DEFAULT 1,
        dispute_supported INTEGER NOT NULL DEFAULT 1,
        sandbox_available INTEGER NOT NULL DEFAULT 1,
        production_status TEXT NOT NULL DEFAULT 'sandbox_testing',
        onboarding_stage TEXT NOT NULL DEFAULT 'Sandbox credentials received',
        contract_start_date TEXT NOT NULL DEFAULT '',
        contract_expiry_date TEXT NOT NULL DEFAULT '',
        last_tested_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_credential_refs (
        id TEXT PRIMARY KEY,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code) ON DELETE CASCADE,
        environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
        label TEXT NOT NULL,
        encrypted_blob TEXT NOT NULL,
        masked_preview TEXT NOT NULL,
        version_number INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by_email TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS merchant_provider_mappings (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code) ON DELETE CASCADE,
        provider_merchant_ref TEXT NOT NULL DEFAULT '',
        mid_ref TEXT NOT NULL DEFAULT '',
        tid_ref TEXT NOT NULL DEFAULT '',
        method_matrix_json TEXT NOT NULL DEFAULT '{}',
        commercial_agreement_ref TEXT NOT NULL DEFAULT '',
        settlement_cycle_override_days INTEGER,
        integration_status TEXT NOT NULL DEFAULT 'sandbox_configured' CHECK (integration_status IN ('draft', 'sandbox_configured', 'uat_passed', 'active', 'suspended')),
        sandbox_status TEXT NOT NULL DEFAULT 'active' CHECK (sandbox_status IN ('pending', 'active', 'failed')),
        production_status TEXT NOT NULL DEFAULT 'not_requested' CHECK (production_status IN ('not_requested', 'pending_approval', 'approved', 'suspended')),
        activation_checklist_json TEXT NOT NULL DEFAULT '{}',
        activated_at TEXT,
        last_tested_at TEXT,
        updated_at TEXT NOT NULL,
        UNIQUE (merchant_id, provider_code)
      );

      -- 5. Disputes & Chargebacks
      CREATE TABLE IF NOT EXISTS disputes (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        reason TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        currency TEXT NOT NULL DEFAULT 'INR',
        dispute_date TEXT NOT NULL,
        response_deadline TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'dispute_received' CHECK (stage IN ('dispute_received', 'merchant_notified', 'evidence_requested', 'evidence_submitted', 'under_provider_review', 'won', 'lost', 'reversed', 'closed')),
        evidence_required TEXT NOT NULL DEFAULT '',
        evidence_doc_ids_json TEXT NOT NULL DEFAULT '[]',
        merchant_response TEXT NOT NULL DEFAULT '',
        provider_response TEXT NOT NULL DEFAULT '',
        final_outcome TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dispute_events (
        id TEXT PRIMARY KEY,
        dispute_id TEXT NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
        actor_email TEXT NOT NULL,
        stage TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      -- 6. Reconciliation Batches & Exceptions
      CREATE TABLE IF NOT EXISTS reconciliation_batches (
        id TEXT PRIMARY KEY,
        provider_code TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'csv_import',
        total_rows INTEGER NOT NULL DEFAULT 0,
        matched_rows INTEGER NOT NULL DEFAULT 0,
        exception_rows INTEGER NOT NULL DEFAULT 0,
        uploaded_by_email TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reconciliation_exceptions (
        id TEXT PRIMARY KEY,
        batch_id TEXT REFERENCES reconciliation_batches(id) ON DELETE SET NULL,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        provider_code TEXT NOT NULL,
        exception_type TEXT NOT NULL CHECK (exception_type IN ('missing_provider', 'missing_internal', 'amount_mismatch', 'duplicate_record', 'status_mismatch', 'settlement_mismatch', 'refund_mismatch')),
        difference_minor INTEGER NOT NULL DEFAULT 0,
        reason TEXT NOT NULL,
        assigned_owner_email TEXT NOT NULL DEFAULT '',
        investigation_status TEXT NOT NULL DEFAULT 'open' CHECK (investigation_status IN ('open', 'investigating', 'resolved', 'escalated')),
        resolution_notes TEXT NOT NULL DEFAULT '',
        resolved_at TEXT,
        created_at TEXT NOT NULL
      );

      -- 7. Commercial Plans & Revenue Ledger
      CREATE TABLE IF NOT EXISTS commercial_plans (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL REFERENCES payment_providers(code),
        payment_method TEXT NOT NULL DEFAULT 'all',
        txn_category TEXT NOT NULL DEFAULT 'Domestic Standard',
        provider_cost_bps INTEGER NOT NULL CHECK (provider_cost_bps >= 0),
        merchant_price_bps INTEGER NOT NULL CHECK (merchant_price_bps >= 0),
        quickpay_markup_bps INTEGER NOT NULL,
        revenue_share_pct REAL NOT NULL DEFAULT 100,
        tax_pct REAL NOT NULL DEFAULT 18,
        tier_rule_summary TEXT NOT NULL DEFAULT 'Standard Sandbox Plan',
        effective_date TEXT NOT NULL,
        expiry_date TEXT,
        approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'pending_approval', 'approved', 'superseded')),
        approved_by_email TEXT,
        version_number INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS revenue_ledger (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL,
        commercial_plan_id TEXT REFERENCES commercial_plans(id) ON DELETE SET NULL,
        eligible_gmv_minor INTEGER NOT NULL,
        provider_cost_minor INTEGER NOT NULL,
        merchant_charge_minor INTEGER NOT NULL,
        quickpay_revenue_minor INTEGER NOT NULL,
        tax_minor INTEGER NOT NULL DEFAULT 0,
        commission_status TEXT NOT NULL DEFAULT 'earned' CHECK (commission_status IN ('expected', 'earned', 'pending', 'reversed')),
        recorded_at TEXT NOT NULL
      );

      -- 8. Real-Time Operations Alert Rules, Alerts, Notifications & Scheduled Reports
      CREATE TABLE IF NOT EXISTS ops_alert_rules (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        metric_key TEXT NOT NULL,
        threshold_value REAL NOT NULL,
        comparison TEXT NOT NULL CHECK (comparison IN ('lt', 'gt')),
        priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
        is_enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ops_alerts (
        id TEXT PRIMARY KEY,
        rule_code TEXT NOT NULL,
        title TEXT NOT NULL,
        priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
        owner_email TEXT,
        provider_code TEXT,
        merchant_id TEXT REFERENCES merchants(id) ON DELETE SET NULL,
        observed_value TEXT NOT NULL DEFAULT '',
        root_cause TEXT NOT NULL DEFAULT '',
        resolution_notes TEXT NOT NULL DEFAULT '',
        triggered_at TEXT NOT NULL,
        resolved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_scope TEXT NOT NULL CHECK (recipient_scope IN ('platform', 'merchant')),
        merchant_id TEXT REFERENCES merchants(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        delivery_channel TEXT NOT NULL DEFAULT 'in_app_simulated' CHECK (delivery_channel IN ('in_app_simulated', 'email_simulated', 'sms_simulated')),
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scheduled_reports (
        id TEXT PRIMARY KEY,
        report_type TEXT NOT NULL,
        cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
        recipient_email TEXT NOT NULL,
        format TEXT NOT NULL DEFAULT 'csv',
        created_by_email TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_leads_stage ON merchant_leads(stage);
      CREATE INDEX IF NOT EXISTS idx_leads_email ON merchant_leads(email);
      CREATE INDEX IF NOT EXISTS idx_docs_owner ON documents(owner_type, owner_id);
      CREATE INDEX IF NOT EXISTS idx_disputes_merchant ON disputes(merchant_id, stage);
      CREATE INDEX IF NOT EXISTS idx_recon_exc_status ON reconciliation_exceptions(investigation_status);
      CREATE INDEX IF NOT EXISTS idx_alerts_status ON ops_alerts(status, priority);
      CREATE INDEX IF NOT EXISTS idx_notif_scope ON notifications(recipient_scope, merchant_id, is_read);
    `,
  },
  {
    version: 3,
    name: '003_quickpay_orchestration_v1',
    up: `
      CREATE TABLE IF NOT EXISTS qp_merchants (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        business_name TEXT NOT NULL,
        support_email TEXT NOT NULL,
        website_url TEXT NOT NULL DEFAULT '',
        gstin TEXT NOT NULL DEFAULT '',
        settlement_cycle TEXT NOT NULL DEFAULT 'T+1',
        test_balance_paise INTEGER NOT NULL DEFAULT 25000000 CHECK (test_balance_paise >= 0),
        default_provider TEXT NOT NULL DEFAULT 'payu_sandbox',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_transactions (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        txnid TEXT NOT NULL UNIQUE,
        mihpayid TEXT,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        currency TEXT NOT NULL DEFAULT 'INR',
        method TEXT NOT NULL CHECK (method IN ('upi', 'card', 'netbanking', 'wallet')),
        status TEXT NOT NULL CHECK (status IN ('created', 'pending', 'success', 'failed', 'refunded', 'partially_refunded', 'hash_mismatch')),
        provider TEXT NOT NULL DEFAULT 'payu_sandbox',
        product_info TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        customer_phone TEXT NOT NULL DEFAULT '',
        failure_reason TEXT,
        raw_request_json TEXT NOT NULL DEFAULT '{}',
        raw_response_json TEXT NOT NULL DEFAULT '{}',
        timeline_json TEXT NOT NULL DEFAULT '[]',
        verified_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_refunds (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES qp_transactions(id) ON DELETE CASCADE,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        refund_token TEXT NOT NULL UNIQUE,
        mihpayid TEXT,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'processed', 'failed')),
        reason TEXT NOT NULL,
        raw_response_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_settlements (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        settlement_ref TEXT NOT NULL UNIQUE,
        cycle_type TEXT NOT NULL CHECK (cycle_type IN ('T+0', 'T+1')),
        gross_paise INTEGER NOT NULL CHECK (gross_paise >= 0),
        fee_paise INTEGER NOT NULL CHECK (fee_paise >= 0),
        expected_paise INTEGER NOT NULL CHECK (expected_paise >= 0),
        settled_paise INTEGER NOT NULL CHECK (settled_paise >= 0),
        status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'processed')),
        payout_date TEXT NOT NULL,
        is_simulated INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_payment_links (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        code TEXT NOT NULL UNIQUE,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'pending', 'success', 'failed')),
        expires_at TEXT NOT NULL,
        txnid TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_contacts (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'vendor',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_fund_accounts (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        contact_id TEXT NOT NULL REFERENCES qp_contacts(id) ON DELETE CASCADE,
        account_type TEXT NOT NULL CHECK (account_type IN ('bank_account', 'vpa')),
        masked_account TEXT NOT NULL,
        ifsc TEXT,
        vpa TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_payouts (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        fund_account_id TEXT NOT NULL REFERENCES qp_fund_accounts(id) ON DELETE CASCADE,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        mode TEXT NOT NULL DEFAULT 'IMPS',
        purpose TEXT NOT NULL DEFAULT 'vendor_payout',
        status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'processed', 'reversed')),
        utr TEXT,
        failure_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_webhook_events (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        event_key TEXT NOT NULL UNIQUE,
        event_type TEXT NOT NULL,
        provider TEXT NOT NULL,
        signature_valid INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL DEFAULT '{}',
        processed_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_routing_rules (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 1,
        method TEXT NOT NULL,
        min_amount_paise INTEGER NOT NULL DEFAULT 0,
        max_amount_paise INTEGER NOT NULL DEFAULT 100000000,
        primary_provider TEXT NOT NULL,
        fallback_provider TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qp_provider_configs (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL REFERENCES qp_merchants(id) ON DELETE CASCADE,
        provider_code TEXT NOT NULL,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        simulated_outage INTEGER NOT NULL DEFAULT 0,
        priority INTEGER NOT NULL DEFAULT 1,
        fee_bps INTEGER NOT NULL DEFAULT 175,
        avg_latency_ms INTEGER NOT NULL DEFAULT 220,
        success_rate REAL NOT NULL DEFAULT 97.5,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        UNIQUE (merchant_id, provider_code)
      );

      CREATE INDEX IF NOT EXISTS idx_qp_txns_created ON qp_transactions(merchant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_qp_txns_status ON qp_transactions(merchant_id, status);
      CREATE INDEX IF NOT EXISTS idx_qp_txns_method ON qp_transactions(merchant_id, method);
      CREATE INDEX IF NOT EXISTS idx_qp_txns_mihpayid ON qp_transactions(mihpayid);
      CREATE INDEX IF NOT EXISTS idx_qp_refunds_txn ON qp_refunds(transaction_id);
      CREATE INDEX IF NOT EXISTS idx_qp_settlements_date ON qp_settlements(merchant_id, payout_date DESC);
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedStmt = db.prepare('SELECT version FROM schema_migrations WHERE version = ?');
  const insertStmt = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of MIGRATIONS) {
    const existing = appliedStmt.get(migration.version) as { version: number } | undefined;
    if (!existing) {
      if (migration.disableForeignKeys) {
        db.exec('PRAGMA foreign_keys = OFF;');
      }
      db.exec('BEGIN;');
      try {
        db.exec(migration.up);
        insertStmt.run(migration.version, migration.name, new Date().toISOString());
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      } finally {
        if (migration.disableForeignKeys) {
          db.exec('PRAGMA foreign_keys = ON;');
        }
      }
    }
  }
}
