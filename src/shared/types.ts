export type PlatformRoleCode =
  | 'super_admin'
  | 'founder'
  | 'business_head'
  | 'sales_manager'
  | 'relationship_manager'
  | 'merchant_onboarding'
  | 'kyc_reviewer'
  | 'payment_ops'
  | 'finance'
  | 'tech_admin'
  | 'customer_support'
  | 'auditor'
  | 'ops_admin';

export type MerchantRoleCode =
  | 'merchant_owner'
  | 'merchant_admin'
  | 'finance_manager'
  | 'ops_user'
  | 'developer'
  | 'merchant_analyst';

export type RoleCode = PlatformRoleCode | MerchantRoleCode;

export const PLATFORM_ROLE_CODES: PlatformRoleCode[] = [
  'super_admin',
  'founder',
  'business_head',
  'sales_manager',
  'relationship_manager',
  'merchant_onboarding',
  'kyc_reviewer',
  'payment_ops',
  'finance',
  'tech_admin',
  'customer_support',
  'auditor',
  'ops_admin',
];

export const MERCHANT_ROLE_CODES: MerchantRoleCode[] = [
  'merchant_owner',
  'merchant_admin',
  'finance_manager',
  'ops_user',
  'developer',
  'merchant_analyst',
];

export type BuiltinProviderCode = 'payu' | 'razorpay' | 'cashfree' | 'paytm' | 'stripe';
export type ProviderCode = string;

export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'wallet';

export type PaymentIntentStatus =
  | 'created'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'refunded'
  | 'partially_refunded';

export type TransactionStatus =
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refunded'
  | 'partially_refunded';

export type FailureCategory =
  | 'Insufficient funds'
  | 'Do not honour'
  | 'Invalid payment details'
  | 'Authentication failure'
  | 'Issuer unavailable'
  | 'Network error'
  | 'Provider timeout'
  | 'Technical error'
  | 'Risk rejection'
  | 'Merchant configuration issue'
  | 'Unknown or unmapped error';

export type ProviderHealthStatus = 'operational' | 'degraded' | 'down';

export type RoutingPreferenceMode = 'priority' | 'cost' | 'performance';

export type OnboardingStatus = 'pending_review' | 'sandbox_active' | 'suspended';

export const MERCHANT_CRM_STAGES = [
  'Prospect identified',
  'Lead created',
  'Contact initiated',
  'Interested',
  'Commercial discussion',
  'Proposal shared',
  'Commercials negotiated',
  'Agreement pending',
  'Onboarding initiated',
  'Documents pending',
  'KYC under review',
  'Integration pending',
  'Testing',
  'UAT completed',
  'Go-live approval pending',
  'Active',
  'Dormant',
  'Lost',
  'Suspended',
] as const;

export type MerchantCrmStage = (typeof MERCHANT_CRM_STAGES)[number];

export const PROVIDER_ONBOARDING_STAGES = [
  'Provider identified',
  'Business introduction',
  'Commercial discussion',
  'Technical discussion',
  'Partnership proposal',
  'Commercial negotiation',
  'Legal documentation',
  'Agreement under review',
  'Agreement executed',
  'Sandbox access requested',
  'Sandbox credentials received',
  'Technical integration',
  'Testing',
  'Production approval',
  'Merchant enablement',
  'Active provider',
  'Suspended or terminated',
] as const;

export type ProviderOnboardingStage = (typeof PROVIDER_ONBOARDING_STAGES)[number];

export type DocumentStatus =
  | 'not_submitted'
  | 'submitted'
  | 'under_review'
  | 'accepted'
  | 'rejected'
  | 'reupload_required'
  | 'expired'
  | 'verification_pending';

export type DocumentScope =
  | 'merchant_kyc'
  | 'provider_agreement'
  | 'commercial_annexure'
  | 'technical_doc'
  | 'dispute_evidence'
  | 'settlement_report'
  | 'reconciliation_file'
  | 'internal_doc';

export type DisputeStage =
  | 'dispute_received'
  | 'merchant_notified'
  | 'evidence_requested'
  | 'evidence_submitted'
  | 'under_provider_review'
  | 'won'
  | 'lost'
  | 'reversed'
  | 'closed';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  isPlatformAdmin: boolean;
  merchantId: string | null;
  merchantName: string | null;
  merchantCode: string | null;
  permissions: string[];
}

export interface SetupStatus {
  platformAdminClaimed: boolean;
  envPasscodeConfigured: boolean;
  sandboxAccounts: Array<{
    email: string;
    fullName: string;
    roleCode: RoleCode;
    merchantName: string | null;
    claimed: boolean;
  }>;
}

export interface RoutingCandidateTrace {
  providerCode: ProviderCode;
  displayLabel: string;
  eligible: boolean;
  reason: string;
  priorityRank: number;
  feeBps: number;
  simulatedSuccessRate: number;
  avgLatencyMs: number;
}

export interface RoutingDecisionTrace {
  selectedProvider: ProviderCode | null;
  fallbackProvider: ProviderCode | null;
  matchedRuleId: string | null;
  matchedRuleName: string;
  preferenceMode: RoutingPreferenceMode;
  fallbackUsed: boolean;
  summary: string;
  candidates: RoutingCandidateTrace[];
}

export interface PaymentProviderDefinition {
  id: string;
  code: ProviderCode;
  displayName: string;
  category: string;
  adapterStatus: string;
  supportedMethods: PaymentMethod[];
  supportedCurrencies: string[];
  baseFeeBps: number;
  description: string;
}

export interface ProviderConfiguration {
  id: string;
  merchantId: string;
  providerCode: ProviderCode;
  displayLabel: string;
  priorityRank: number;
  isEnabled: boolean;
  healthStatus: ProviderHealthStatus;
  sandboxMode: boolean;
  feeBps: number;
  avgLatencyMs: number;
  simulatedSuccessRate: number;
  updatedAt: string;
}

export interface RoutingRule {
  id: string;
  merchantId: string;
  name: string;
  priorityOrder: number;
  isActive: boolean;
  paymentMethods: PaymentMethod[];
  minAmountMinor: number;
  maxAmountMinor: number;
  targetProviderCode: ProviderCode;
  fallbackProviderCode: ProviderCode | null;
  preferenceMode: RoutingPreferenceMode;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionRecord {
  id: string;
  paymentIntentId: string;
  merchantId: string;
  merchantName?: string;
  providerCode: ProviderCode;
  paymentMethod: PaymentMethod;
  amountMinor: number;
  currency: string;
  feeMinor: number;
  netAmountMinor: number;
  status: TransactionStatus;
  providerTxnId: string;
  customerRef: string;
  orderRef: string;
  routingExplanation: string;
  failureCategory?: string | null;
  providerResponseCode?: string | null;
  providerResponseDesc?: string | null;
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentAttemptRecord {
  id: string;
  paymentIntentId: string;
  attemptNumber: number;
  providerCode: ProviderCode;
  status: string;
  providerRef: string;
  latencyMs: number;
  routingDecision: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface RefundRecord {
  id: string;
  transactionId: string;
  merchantId: string;
  providerCode: ProviderCode;
  amountMinor: number;
  currency: string;
  reason: string;
  status: 'processing' | 'succeeded' | 'failed' | 'rejected';
  approvalStatus?: string;
  providerRefundId: string;
  createdAt: string;
}

export interface SettlementRecord {
  id: string;
  merchantId: string;
  providerCode: ProviderCode;
  settlementRef: string;
  grossAmountMinor: number;
  feeMinor: number;
  taxOnFeeMinor?: number;
  refundDeductionMinor: number;
  chargebackDeductionMinor?: number;
  netAmountMinor: number;
  currency: string;
  txnCount: number;
  status: string;
  settlementDate: string;
  expectedSettlementDate?: string;
  actualSettlementDate?: string | null;
  utrRef: string;
  createdAt: string;
}

export interface ReconciliationRecord {
  id: string;
  merchantId: string;
  transactionId: string;
  settlementId: string | null;
  providerCode: ProviderCode;
  expectedAmountMinor: number;
  settledAmountMinor: number;
  varianceMinor: number;
  matchStatus: 'matched' | 'variance' | 'pending' | 'disputed';
  notes: string;
  reconciledAt: string;
}

export interface WebhookEventRecord {
  id: string;
  merchantId: string;
  eventType: string;
  source: 'platform_outbound' | 'provider_inbound';
  providerCode: ProviderCode | null;
  targetUrl: string;
  payloadJson: string;
  signatureHeader: string;
  deliveryStatus: 'delivered' | 'pending' | 'failed' | 'verified';
  httpStatus: number;
  attemptCount: number;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  merchantId: string;
  name: string;
  keyPrefix: string;
  environment: 'sandbox';
  scopes: string[];
  status: 'active' | 'revoked';
  lastUsedAt: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: string;
  merchantId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  detailsJson: string;
  ipAddress: string;
  createdAt: string;
}

export interface MerchantSummary {
  id: string;
  organisationId: string;
  organisationName: string;
  name: string;
  merchantCode: string;
  businessType: string;
  websiteUrl: string;
  settlementCurrency: string;
  onboardingStatus: OnboardingStatus;
  sandboxEnabled: boolean;
  supportEmail: string;
  webhookUrl: string;
  createdAt: string;
  txnCount?: number;
  totalVolumeMinor?: number;
}

export interface SupportTicketRecord {
  id: string;
  merchantId: string;
  subject: string;
  category: string;
  priority: 'low' | 'medium' | 'high';
  description: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
}

export interface MerchantLeadRecord {
  id: string;
  legalEntityName: string;
  brandName: string;
  websiteUrl: string;
  industry: string;
  businessCategory: string;
  entityType: string;
  registeredAddress: string;
  operatingAddress: string;
  registeredState: string;
  gstin: string;
  pan: string;
  cinLlpin: string;
  contactPerson: string;
  designation: string;
  email: string;
  mobile: string;
  expectedMonthlyGmvMinor: number;
  currentGateway: string;
  currentSuccessRate: number | null;
  avgTicketSizeMinor: number;
  expectedTxnVolume: number;
  paymentMethodsRequired: string[];
  integrationType: string;
  stage: MerchantCrmStage;
  assignedSalesManager: string;
  onboardingOwner: string;
  leadSource: string;
  priority: 'low' | 'medium' | 'high' | 'strategic';
  expectedClosureDate: string;
  nextFollowUpDate: string;
  internalRemarks: string;
  linkedMerchantId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadActivityRecord {
  id: string;
  leadId: string;
  activityType: 'call' | 'meeting' | 'email' | 'proposal' | 'note' | 'stage_change';
  summary: string;
  actorEmail: string;
  nextReminderDate: string;
  createdAt: string;
}

export interface MerchantOnboardingAppRecord {
  id: string;
  merchantId: string;
  merchantName?: string;
  currentStep: number;
  status: 'draft' | 'submitted' | 'in_review' | 'changes_requested' | 'approved' | 'rejected';
  legalEntityName: string;
  brandName: string;
  constitution: string;
  registeredAddress: string;
  websiteUrl: string;
  industryCategory: string;
  incorporationDate: string;
  gstStatus: string;
  gstin: string;
  panMasked: string;
  cinLlpin: string;
  repName: string;
  repDesignation: string;
  repEmail: string;
  repPhone: string;
  repAuthorisationStatus: string;
  bankAccountHolder: string;
  bankName: string;
  bankAccountMasked: string;
  bankAccountType: string;
  bankIfsc: string;
  bankVerificationStatus: 'pending' | 'verified' | 'rejected';
  riskClassification: 'low' | 'medium' | 'high';
  riskChecklist: Record<string, boolean>;
  activationChecklist: Record<string, boolean>;
  submittedByUserId: string | null;
  reviewerUserId: string | null;
  reviewerRemarks: string;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRecord {
  id: string;
  scope: DocumentScope;
  ownerType: 'merchant' | 'provider' | 'dispute' | 'platform';
  ownerId: string;
  docType: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  checksumSha256: string;
  versionNumber: number;
  status: DocumentStatus;
  malwareScanStatus: 'clean_simulated' | 'pending' | 'flagged';
  retentionDays: number;
  expiryDate: string | null;
  uploadedByEmail: string;
  verificationOwnerEmail: string | null;
  reviewRemarks: string;
  rejectionReason: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ProviderOnboardingProfileRecord {
  id: string;
  providerCode: string;
  legalName: string;
  brandName: string;
  category: string;
  websiteUrl: string;
  relationshipOwner: string;
  businessContact: string;
  technicalContact: string;
  escalationContact: string;
  commercialModel: string;
  pricingNotes: string;
  settlementCycleDays: number;
  supportedMethods: string[];
  supportedCurrencies: string[];
  supportedTxnTypes: string[];
  refundSupported: boolean;
  webhookSupported: boolean;
  disputeSupported: boolean;
  sandboxAvailable: boolean;
  productionStatus: 'not_integrated' | 'sandbox_testing' | 'uat' | 'production_ready' | 'suspended';
  onboardingStage: ProviderOnboardingStage;
  contractStartDate: string;
  contractExpiryDate: string;
  credentialRefLabel: string;
  credentialMasked: string;
  credentialVersion: number;
  lastTestedAt: string | null;
  updatedAt: string;
}

export interface MerchantProviderMappingRecord {
  id: string;
  merchantId: string;
  merchantName?: string;
  providerCode: string;
  providerName?: string;
  providerMerchantRef: string;
  midRef: string;
  tidRef: string;
  methodMatrix: Record<string, 'enabled' | 'pending' | 'unsupported'>;
  commercialAgreementRef: string;
  settlementCycleOverrideDays: number | null;
  integrationStatus: 'draft' | 'sandbox_configured' | 'uat_passed' | 'active' | 'suspended';
  sandboxStatus: 'pending' | 'active' | 'failed';
  productionStatus: 'not_requested' | 'pending_approval' | 'approved' | 'suspended';
  activationChecklist: Record<string, boolean>;
  activatedAt: string | null;
  lastTestedAt: string | null;
  updatedAt: string;
}

export interface DisputeRecord {
  id: string;
  transactionId: string;
  merchantId: string;
  merchantName?: string;
  providerCode: string;
  reason: string;
  amountMinor: number;
  currency: string;
  disputeDate: string;
  responseDeadline: string;
  stage: DisputeStage;
  evidenceRequired: string;
  evidenceDocIds: string[];
  merchantResponse: string;
  providerResponse: string;
  finalOutcome: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReconciliationExceptionRecord {
  id: string;
  batchId: string | null;
  merchantId: string;
  merchantName?: string;
  transactionId: string | null;
  providerCode: string;
  exceptionType:
    | 'missing_provider'
    | 'missing_internal'
    | 'amount_mismatch'
    | 'duplicate_record'
    | 'status_mismatch'
    | 'settlement_mismatch'
    | 'refund_mismatch';
  differenceMinor: number;
  reason: string;
  assignedOwnerEmail: string;
  investigationStatus: 'open' | 'investigating' | 'resolved' | 'escalated';
  resolutionNotes: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface CommercialPlanRecord {
  id: string;
  merchantId: string;
  merchantName?: string;
  providerCode: string;
  paymentMethod: string;
  txnCategory: string;
  providerCostBps: number;
  merchantPriceBps: number;
  quickpayMarkupBps: number;
  revenueSharePct: number;
  taxPct: number;
  tierRuleSummary: string;
  effectiveDate: string;
  expiryDate: string | null;
  approvalStatus: 'draft' | 'pending_approval' | 'approved' | 'superseded';
  approvedByEmail: string | null;
  versionNumber: number;
  createdAt: string;
}

export interface OpsAlertRuleRecord {
  id: string;
  code: string;
  name: string;
  metricKey: string;
  thresholdValue: number;
  comparison: 'lt' | 'gt';
  priority: 'low' | 'medium' | 'high' | 'critical';
  isEnabled: boolean;
  updatedAt: string;
}

export interface OpsAlertRecord {
  id: string;
  ruleCode: string;
  title: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'acknowledged' | 'resolved';
  ownerEmail: string | null;
  providerCode: string | null;
  merchantId: string | null;
  observedValue: string;
  rootCause: string;
  resolutionNotes: string;
  triggeredAt: string;
  resolvedAt: string | null;
}

export interface NotificationRecord {
  id: string;
  recipientScope: 'platform' | 'merchant';
  merchantId: string | null;
  category: string;
  title: string;
  body: string;
  deliveryChannel: 'in_app_simulated' | 'email_simulated' | 'sms_simulated';
  isRead: boolean;
  createdAt: string;
}
