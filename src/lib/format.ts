export function formatMinorCurrency(amountMinor: number, currency = 'INR'): string {
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency.toUpperCase()} ${major.toFixed(2)}`;
  }
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRoleLabel(role: string): string {
  const labels: Record<string, string> = {
    super_admin: 'Super Administrator',
    founder: 'Founder',
    business_head: 'Business Head',
    sales_manager: 'Sales Manager',
    relationship_manager: 'Relationship Manager',
    merchant_onboarding: 'Merchant Onboarding',
    kyc_reviewer: 'KYC Reviewer',
    payment_ops: 'Payment Operations',
    finance: 'Finance',
    tech_admin: 'Technical Administrator',
    customer_support: 'Customer Support',
    auditor: 'Read-only Auditor',
    ops_admin: 'Operations Administrator',
    merchant_owner: 'Merchant Owner',
    merchant_admin: 'Merchant Administrator',
    finance_manager: 'Finance Manager',
    ops_user: 'Operations User',
    developer: 'Developer',
    merchant_analyst: 'Read-only Analyst',
  };
  return labels[role] ?? role;
}

export function formatProviderName(code: string): string {
  switch (code) {
    case 'razorpay':
      return 'Razorpay';
    case 'payu':
      return 'PayU';
    case 'cashfree':
      return 'Cashfree';
    case 'paytm':
      return 'Paytm';
    case 'stripe':
      return 'Stripe';
    default:
      return code.charAt(0).toUpperCase() + code.slice(1);
  }
}

export function formatMethodLabel(method: string): string {
  switch (method) {
    case 'upi':
      return 'UPI';
    case 'card':
      return 'Card';
    case 'netbanking':
      return 'Netbanking';
    case 'wallet':
      return 'Wallet';
    default:
      return method;
  }
}
