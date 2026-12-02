import crypto from 'node:crypto';

export interface PayuRequestHashInput {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  salt: string;
}

export interface PayuResponseHashInput {
  salt: string;
  status: string;
  udf5?: string;
  udf4?: string;
  udf3?: string;
  udf2?: string;
  udf1?: string;
  email: string;
  firstname: string;
  productinfo: string;
  amount: string;
  txnid: string;
  key: string;
  additionalCharges?: string;
}

export function sha512Hex(input: string): string {
  return crypto.createHash('sha512').update(input, 'utf8').digest('hex').toLowerCase();
}

/**
 * PayU Request Hash:
 * sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT)
 * Preserves exactly 5 UDF slots plus 6 trailing pipes before SALT.
 */
export function buildPayuRequestHashString(input: PayuRequestHashInput): string {
  return [
    input.key,
    input.txnid,
    input.amount,
    input.productinfo,
    input.firstname,
    input.email,
    input.udf1 ?? '',
    input.udf2 ?? '',
    input.udf3 ?? '',
    input.udf4 ?? '',
    input.udf5 ?? '',
    '',
    '',
    '',
    '',
    '',
    input.salt,
  ].join('|');
}

export function computePayuRequestHash(input: PayuRequestHashInput): string {
  return sha512Hex(buildPayuRequestHashString(input));
}

/**
 * PayU Response (Reverse) Hash:
 * sha512(SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
 * Supports optional additionalCharges prefix when PayU sends it.
 */
export function buildPayuResponseHashString(input: PayuResponseHashInput): string {
  const base = [
    input.salt,
    input.status,
    '',
    '',
    '',
    '',
    '',
    input.udf5 ?? '',
    input.udf4 ?? '',
    input.udf3 ?? '',
    input.udf2 ?? '',
    input.udf1 ?? '',
    input.email,
    input.firstname,
    input.productinfo,
    input.amount,
    input.txnid,
    input.key,
  ];
  if (input.additionalCharges && input.additionalCharges.trim().length > 0) {
    return [input.additionalCharges.trim(), ...base].join('|');
  }
  return base.join('|');
}

export function computePayuResponseHash(input: PayuResponseHashInput): string {
  return sha512Hex(buildPayuResponseHashString(input));
}

export function verifyPayuResponseHash(
  input: PayuResponseHashInput,
  receivedHash: string
): boolean {
  const expected = computePayuResponseHash(input);
  const actual = String(receivedHash ?? '').trim().toLowerCase();
  if (expected.length !== actual.length || expected.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
}

/**
 * PayU Postservice Command Hash:
 * sha512(key|command|var1|SALT)
 */
export function computePayuCommandHash(
  key: string,
  command: string,
  var1: string,
  salt: string
): string {
  return sha512Hex(`${key}|${command}|${var1}|${salt}`);
}

export function assertMatchingAmountAndTxnId(
  storedTxnId: string,
  storedAmountPaise: number,
  callbackTxnId: string,
  callbackAmount: string
): { valid: boolean; reason?: string } {
  if (!callbackTxnId || callbackTxnId.trim() !== storedTxnId) {
    return { valid: false, reason: 'txnid_mismatch' };
  }
  const parsed = Number(callbackAmount);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false, reason: 'invalid_amount' };
  }
  const callbackPaise = Math.round(parsed * 100);
  if (callbackPaise !== storedAmountPaise) {
    return { valid: false, reason: 'amount_mismatch' };
  }
  return { valid: true };
}
