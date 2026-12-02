import crypto from 'node:crypto';
import net from 'node:net';

export function signWebhookPayload(
  payloadString: string,
  secret: string,
  timestampSec = Math.floor(Date.now() / 1000)
): string {
  const signedPayload = `${timestampSec}.${payloadString}`;
  const hmac = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${timestampSec},v1=${hmac}`;
}

export function verifyWebhookSignature(params: {
  payloadString: string;
  signatureHeader: string;
  secret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): { valid: boolean; reason: string; timestampSec?: number } {
  const tolerance = params.toleranceSeconds ?? 300;
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  const parts = params.signatureHeader.split(',').map((p) => p.trim());
  const tPart = parts.find((p) => p.startsWith('t='));
  const v1Part = parts.find((p) => p.startsWith('v1='));

  if (!tPart || !v1Part) {
    return { valid: false, reason: 'Missing required t= or v1= signature components.' };
  }

  const timestampSec = Number(tPart.slice(2));
  const providedSig = v1Part.slice(3);

  if (!Number.isFinite(timestampSec) || !/^[a-f0-9]{64}$/i.test(providedSig)) {
    return { valid: false, reason: 'Malformed timestamp or HMAC digest format.' };
  }

  if (Math.abs(nowSec - timestampSec) > tolerance) {
    return {
      valid: false,
      reason: `Timestamp outside replay tolerance window (${tolerance}s).`,
      timestampSec,
    };
  }

  const expectedSig = crypto
    .createHmac('sha256', params.secret)
    .update(`${timestampSec}.${params.payloadString}`, 'utf8')
    .digest('hex');

  const providedBuf = Buffer.from(providedSig.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedSig.toLowerCase(), 'hex');

  if (providedBuf.length !== expectedBuf.length) {
    return { valid: false, reason: 'Signature length mismatch.', timestampSec };
  }

  const match = crypto.timingSafeEqual(providedBuf, expectedBuf);
  return {
    valid: match,
    reason: match ? 'HMAC-SHA256 signature and timestamp verified.' : 'HMAC-SHA256 signature mismatch.',
    timestampSec,
  };
}

function isPrivateIpOrHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  if (net.isIPv4(lower)) {
    const octets = lower.split('.').map(Number);
    if (octets[0] === 10) return true;
    if (octets[0] === 127) return true;
    if (octets[0] === 169 && octets[1] === 254) return true;
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 192 && octets[1] === 168) return true;
    if (octets[0] === 0) return true;
  }

  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }

  return false;
}

export function validateWebhookTargetUrl(rawUrl: string): { ok: boolean; error?: string } {
  if (!rawUrl.trim()) {
    return { ok: false, error: 'Webhook URL cannot be empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Webhook URL must use https: or http: protocol.' };
  }

  if (isPrivateIpOrHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'Webhook URL cannot target loopback, private network, or link-local addresses.',
    };
  }

  return { ok: true };
}
