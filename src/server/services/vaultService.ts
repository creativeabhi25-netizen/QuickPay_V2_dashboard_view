import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function getVaultKey(): Buffer {
  const secret = process.env.QUICKPAY_VAULT_SECRET || process.env.PLATFORM_ADMIN_PASSCODE || 'quickpay-sandbox-local-vault-key-v1';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptVaultSecret(plaintext: string): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function maskSecretValue(raw: string): string {
  const clean = raw.trim();
  if (clean.length <= 4) return '••••';
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

export function maskBankAccount(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, '');
  if (clean.length <= 4) return 'XXXX';
  return `XXXX-XXXX-${clean.slice(-4)}`;
}

export function maskPanNumber(pan: string): string {
  const clean = pan.trim().toUpperCase();
  if (clean.length < 5) return 'XXXXX';
  return `XXXXX${clean.slice(-5)}`;
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.csv', '.txt']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'text/csv',
  'application/csv',
  'text/plain',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function getVaultRoot(): string {
  const root = path.resolve(process.cwd(), 'data', 'vault');
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

export function validateAndStoreVaultFile(params: {
  fileName: string;
  mimeType: string;
  contentBase64: string;
}): {
  ok: true;
  safeFileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  storageRelPath: string;
} | {
  ok: false;
  error: string;
} {
  const rawName = path.basename(params.fileName || '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(rawName).toLowerCase();
  if (!rawName || !ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, error: 'Unsupported file type. Allowed extensions: .pdf, .png, .jpg, .jpeg, .csv, .txt.' };
  }

  const mimeLower = params.mimeType.toLowerCase().split(';')[0].trim();
  if (!ALLOWED_MIME_TYPES.has(mimeLower)) {
    return { ok: false, error: `Unsupported MIME type: ${mimeLower}` };
  }

  let buffer: Buffer;
  try {
    const cleanB64 = params.contentBase64.includes(',')
      ? params.contentBase64.split(',').pop() || ''
      : params.contentBase64;
    buffer = Buffer.from(cleanB64, 'base64');
  } catch {
    return { ok: false, error: 'Invalid base64 document payload.' };
  }

  if (buffer.length === 0) {
    return { ok: false, error: 'Uploaded document cannot be empty.' };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Document exceeds 5 MB sandbox upload limit.' };
  }

  const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const vaultRoot = getVaultRoot();
  const storedName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullTarget = path.resolve(vaultRoot, storedName);

  if (!fullTarget.startsWith(vaultRoot + path.sep)) {
    return { ok: false, error: 'Security violation: invalid vault destination path.' };
  }

  // Encrypt document at rest in vault directory
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope = Buffer.concat([iv, tag, encrypted]);
  fs.writeFileSync(fullTarget, envelope);

  return {
    ok: true,
    safeFileName: rawName,
    mimeType: mimeLower,
    sizeBytes: buffer.length,
    checksumSha256,
    storageRelPath: storedName,
  };
}

export function readVaultFileDecrypted(storageRelPath: string): Buffer | null {
  const vaultRoot = getVaultRoot();
  const cleanRel = path.basename(storageRelPath);
  const fullTarget = path.resolve(vaultRoot, cleanRel);
  if (!fullTarget.startsWith(vaultRoot + path.sep) || !fs.existsSync(fullTarget)) {
    return null;
  }

  const envelope = fs.readFileSync(fullTarget);
  if (envelope.length < 29) return null;
  const iv = envelope.subarray(0, 12);
  const tag = envelope.subarray(12, 28);
  const ciphertext = envelope.subarray(28);
  const key = getVaultKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
