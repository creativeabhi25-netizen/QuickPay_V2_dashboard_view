import type { DatabaseSync } from 'node:sqlite';
import type {
  PaymentMethod,
  ProviderCode,
  ProviderConfiguration,
  RoutingCandidateTrace,
  RoutingDecisionTrace,
  RoutingPreferenceMode,
  RoutingRule,
} from '../../shared/types.ts';
import { getProviderAdapter } from '../adapters/index.ts';

interface RawProviderCfgRow {
  id: string;
  merchant_id: string;
  provider_code: ProviderCode;
  display_label: string;
  priority_rank: number;
  is_enabled: number;
  health_status: 'operational' | 'degraded' | 'down';
  sandbox_mode: number;
  fee_bps: number;
  avg_latency_ms: number;
  simulated_success_rate: number;
  updated_at: string;
}

interface RawRuleRow {
  id: string;
  merchant_id: string;
  name: string;
  priority_order: number;
  is_active: number;
  payment_methods_json: string;
  min_amount_minor: number;
  max_amount_minor: number;
  target_provider_code: ProviderCode;
  fallback_provider_code: ProviderCode | null;
  preference_mode: RoutingPreferenceMode;
  notes: string;
  created_at: string;
  updated_at: string;
}

export function loadMerchantProviderConfigs(
  db: DatabaseSync,
  merchantId: string
): ProviderConfiguration[] {
  const rows = db
    .prepare(
      `SELECT id, merchant_id, provider_code, display_label, priority_rank, is_enabled,
              health_status, sandbox_mode, fee_bps, avg_latency_ms, simulated_success_rate, updated_at
       FROM provider_configurations
       WHERE merchant_id = ?
       ORDER BY priority_rank ASC`
    )
    .all(merchantId) as unknown as RawProviderCfgRow[];

  return rows.map((r) => ({
    id: r.id,
    merchantId: r.merchant_id,
    providerCode: r.provider_code,
    displayLabel: r.display_label,
    priorityRank: r.priority_rank,
    isEnabled: r.is_enabled === 1,
    healthStatus: r.health_status,
    sandboxMode: r.sandbox_mode === 1,
    feeBps: r.fee_bps,
    avgLatencyMs: r.avg_latency_ms,
    simulatedSuccessRate: r.simulated_success_rate,
    updatedAt: r.updated_at,
  }));
}

export function loadMerchantRoutingRules(db: DatabaseSync, merchantId: string): RoutingRule[] {
  const rows = db
    .prepare(
      `SELECT id, merchant_id, name, priority_order, is_active, payment_methods_json,
              min_amount_minor, max_amount_minor, target_provider_code, fallback_provider_code,
              preference_mode, notes, created_at, updated_at
       FROM routing_rules
       WHERE merchant_id = ?
       ORDER BY priority_order ASC`
    )
    .all(merchantId) as unknown as RawRuleRow[];

  return rows.map((r) => ({
    id: r.id,
    merchantId: r.merchant_id,
    name: r.name,
    priorityOrder: r.priority_order,
    isActive: r.is_active === 1,
    paymentMethods: JSON.parse(r.payment_methods_json) as PaymentMethod[],
    minAmountMinor: r.min_amount_minor,
    maxAmountMinor: r.max_amount_minor,
    targetProviderCode: r.target_provider_code,
    fallbackProviderCode: r.fallback_provider_code,
    preferenceMode: r.preference_mode,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function evaluateDeterministicRouting(params: {
  configs: ProviderConfiguration[];
  rules: RoutingRule[];
  paymentMethod: PaymentMethod;
  amountMinor: number;
  currency: string;
}): RoutingDecisionTrace {
  const currencyUpper = params.currency.toUpperCase();

  // Step 1: Evaluate candidate eligibility deterministically
  const candidates: RoutingCandidateTrace[] = params.configs.map((cfg) => {
    const adapter = getProviderAdapter(cfg.providerCode);
    if (!cfg.isEnabled) {
      return {
        providerCode: cfg.providerCode,
        displayLabel: cfg.displayLabel,
        eligible: false,
        reason: 'Disabled in merchant provider configuration',
        priorityRank: cfg.priorityRank,
        feeBps: cfg.feeBps,
        simulatedSuccessRate: cfg.simulatedSuccessRate,
        avgLatencyMs: cfg.avgLatencyMs,
      };
    }
    if (cfg.healthStatus === 'down') {
      return {
        providerCode: cfg.providerCode,
        displayLabel: cfg.displayLabel,
        eligible: false,
        reason: 'Marked down in sandbox provider health settings',
        priorityRank: cfg.priorityRank,
        feeBps: cfg.feeBps,
        simulatedSuccessRate: cfg.simulatedSuccessRate,
        avgLatencyMs: cfg.avgLatencyMs,
      };
    }
    if (!adapter.supportedMethods.includes(params.paymentMethod)) {
      return {
        providerCode: cfg.providerCode,
        displayLabel: cfg.displayLabel,
        eligible: false,
        reason: `Does not support ${params.paymentMethod.toUpperCase()}`,
        priorityRank: cfg.priorityRank,
        feeBps: cfg.feeBps,
        simulatedSuccessRate: cfg.simulatedSuccessRate,
        avgLatencyMs: cfg.avgLatencyMs,
      };
    }
    if (!adapter.supportedCurrencies.includes(currencyUpper)) {
      return {
        providerCode: cfg.providerCode,
        displayLabel: cfg.displayLabel,
        eligible: false,
        reason: `Does not support ${currencyUpper}`,
        priorityRank: cfg.priorityRank,
        feeBps: cfg.feeBps,
        simulatedSuccessRate: cfg.simulatedSuccessRate,
        avgLatencyMs: cfg.avgLatencyMs,
      };
    }
    return {
      providerCode: cfg.providerCode,
      displayLabel: cfg.displayLabel,
      eligible: true,
      reason:
        cfg.healthStatus === 'degraded'
          ? 'Eligible (degraded health penalty applies)'
          : 'Eligible and operational',
      priorityRank: cfg.priorityRank,
      feeBps: cfg.feeBps,
      simulatedSuccessRate: cfg.simulatedSuccessRate,
      avgLatencyMs: cfg.avgLatencyMs,
    };
  });

  const eligibleMap = new Map<ProviderCode, RoutingCandidateTrace>();
  for (const c of candidates) {
    if (c.eligible) eligibleMap.set(c.providerCode, c);
  }

  // Step 2: Match highest-priority active rule for method + amount band
  const matchedRule = params.rules.find(
    (rule) =>
      rule.isActive &&
      rule.paymentMethods.includes(params.paymentMethod) &&
      params.amountMinor >= rule.minAmountMinor &&
      params.amountMinor <= rule.maxAmountMinor
  );

  if (matchedRule) {
    const primaryEligible = eligibleMap.get(matchedRule.targetProviderCode);
    const fallbackEligible = matchedRule.fallbackProviderCode
      ? eligibleMap.get(matchedRule.fallbackProviderCode)
      : undefined;

    if (primaryEligible) {
      // Determine a secondary fallback even if rule didn't name one
      const secondary =
        fallbackEligible ??
        sortCandidatesByPreference(
          candidates.filter((c) => c.eligible && c.providerCode !== primaryEligible.providerCode),
          matchedRule.preferenceMode
        )[0];

      return {
        selectedProvider: primaryEligible.providerCode,
        fallbackProvider: secondary ? secondary.providerCode : null,
        matchedRuleId: matchedRule.id,
        matchedRuleName: matchedRule.name,
        preferenceMode: matchedRule.preferenceMode,
        fallbackUsed: false,
        summary: `Matched rule "${matchedRule.name}" (${matchedRule.preferenceMode} preference) -> selected ${primaryEligible.displayLabel} (${primaryEligible.feeBps} bps).`,
        candidates,
      };
    }

    if (fallbackEligible) {
      return {
        selectedProvider: fallbackEligible.providerCode,
        fallbackProvider: null,
        matchedRuleId: matchedRule.id,
        matchedRuleName: matchedRule.name,
        preferenceMode: matchedRule.preferenceMode,
        fallbackUsed: true,
        summary: `Matched rule "${matchedRule.name}", primary target (${matchedRule.targetProviderCode}) ineligible -> routed to fallback ${fallbackEligible.displayLabel}.`,
        candidates,
      };
    }
  }

  // Step 3: No matching rule or rule targets ineligible — deterministic fallback across eligible providers
  const sortedEligible = sortCandidatesByPreference(
    candidates.filter((c) => c.eligible),
    matchedRule?.preferenceMode ?? 'priority'
  );

  if (sortedEligible.length === 0) {
    return {
      selectedProvider: null,
      fallbackProvider: null,
      matchedRuleId: matchedRule?.id ?? null,
      matchedRuleName: matchedRule?.name ?? 'Default Deterministic Priority',
      preferenceMode: matchedRule?.preferenceMode ?? 'priority',
      fallbackUsed: false,
      summary: `No eligible sandbox provider available for ${params.paymentMethod.toUpperCase()} / ${currencyUpper}.`,
      candidates,
    };
  }

  const chosen = sortedEligible[0];
  const backup = sortedEligible[1] ?? null;

  return {
    selectedProvider: chosen.providerCode,
    fallbackProvider: backup ? backup.providerCode : null,
    matchedRuleId: matchedRule?.id ?? null,
    matchedRuleName: matchedRule ? `${matchedRule.name} (Auto-Fallback)` : 'Default Provider Priority',
    preferenceMode: matchedRule?.preferenceMode ?? 'priority',
    fallbackUsed: Boolean(matchedRule),
    summary: matchedRule
      ? `Rule "${matchedRule.name}" targets unavailable -> fell back to ${chosen.displayLabel} by ${matchedRule.preferenceMode}.`
      : `Selected ${chosen.displayLabel} via default provider priority rank #${chosen.priorityRank}.`,
    candidates,
  };
}

function sortCandidatesByPreference(
  eligible: RoutingCandidateTrace[],
  mode: RoutingPreferenceMode
): RoutingCandidateTrace[] {
  return [...eligible].sort((a, b) => {
    if (mode === 'cost') {
      if (a.feeBps !== b.feeBps) return a.feeBps - b.feeBps;
      return a.priorityRank - b.priorityRank;
    }
    if (mode === 'performance') {
      if (b.simulatedSuccessRate !== a.simulatedSuccessRate) {
        return b.simulatedSuccessRate - a.simulatedSuccessRate;
      }
      return a.avgLatencyMs - b.avgLatencyMs;
    }
    return a.priorityRank - b.priorityRank;
  });
}
