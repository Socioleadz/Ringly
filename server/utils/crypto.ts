import crypto from 'crypto';

// Secrets are strictly loaded from process.env.
// Production & staging fail fast if persistent secrets are missing; ephemeral keys are strictly confined to local dev/test.
const EPHEMERAL_ENCRYPTION_KEY = crypto.randomBytes(32);
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(48).toString('base64url');
const EPHEMERAL_REFRESH_SECRET = crypto.randomBytes(48).toString('base64url');

function isStrictSecretEnv(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging';
}

function getEncryptionKey(): Buffer {
  const fromEnv = process.env.ENCRYPTION_KEY;
  if (fromEnv && fromEnv.length >= 32) {
    return crypto.createHash('sha256').update(fromEnv).digest();
  }
  if (isStrictSecretEnv()) {
    throw new Error('ENCRYPTION_KEY (min 32 chars) must be configured in production/staging.');
  }
  return EPHEMERAL_ENCRYPTION_KEY;
}

export function getJwtSecret(): string {
  if (process.env.JWT_ACCESS_SECRET && process.env.JWT_ACCESS_SECRET.length >= 16) {
    return process.env.JWT_ACCESS_SECRET;
  }
  if (isStrictSecretEnv()) {
    throw new Error('JWT_ACCESS_SECRET (min 32 chars) must be configured in production/staging.');
  }
  return EPHEMERAL_JWT_SECRET;
}

export function getRefreshSecret(): string {
  if (process.env.JWT_REFRESH_SECRET && process.env.JWT_REFRESH_SECRET.length >= 16) {
    return process.env.JWT_REFRESH_SECRET;
  }
  if (isStrictSecretEnv()) {
    throw new Error('JWT_REFRESH_SECRET (min 32 chars) must be configured in production/staging.');
  }
  return EPHEMERAL_REFRESH_SECRET;
}

export function hasProductionEnvSecrets(): boolean {
  return Boolean(
    process.env.ENCRYPTION_KEY &&
      process.env.ENCRYPTION_KEY.length >= 32 &&
      process.env.JWT_ACCESS_SECRET &&
      process.env.JWT_ACCESS_SECRET.length >= 32 &&
      process.env.JWT_REFRESH_SECRET &&
      process.env.JWT_REFRESH_SECRET.length >= 32
  );
}

// --- Password Hashing (scrypt + random salt + timing-safe comparison) ---
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

// --- AES-256-GCM Secret Encryption (Provider Credentials & MFA Secrets) ---
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `gcm:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'gcm') {
    throw new Error('Invalid encrypted secret format');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

// --- Single-use Token Generation & Hashing (Invitations, Resets, Refresh) ---
export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// --- Minimal HS256 JWT (Zero external dependency risk) ---
function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signJwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number
): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyJwt<T extends Record<string, unknown>>(
  token: string,
  secret: string
): T | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  if (!constantTimeEqual(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & {
      exp?: number;
    };
    if (typeof decoded.exp !== 'number' || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// --- RS256 JWT (Vonage Voice API & Client SDK) ---
export function normalizePemKey(rawKey: string): string {
  const trimmed = rawKey.trim().replace(/\\n/g, '\n');
  return trimmed.includes('\n') ? trimmed : trimmed;
}

export function signJwtRs256(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  expiresInSeconds = 3600
): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(
    JSON.stringify({
      ...payload,
      jti: typeof payload.jti === 'string' ? payload.jti : crypto.randomUUID(),
      iat: now,
      exp: now + expiresInSeconds,
    })
  );
  const signingInput = `${header}.${body}`;
  const sig = crypto
    .sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), normalizePemKey(privateKeyPem))
    .toString('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyJwtRs256<T extends Record<string, unknown>>(
  token: string,
  publicKeyPem: string
): T | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  try {
    const ok = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${header}.${body}`, 'utf8'),
      normalizePemKey(publicKeyPem),
      Buffer.from(sig, 'base64url')
    );
    if (!ok) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & {
      exp?: number;
    };
    if (typeof decoded.exp !== 'number' || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function verifySha256PayloadHash(rawBody: string, expectedHex: string): boolean {
  if (!expectedHex) return false;
  const actualHex = crypto.createHash('sha256').update(rawBody, 'utf8').digest('hex');
  return constantTimeEqual(actualHex.toLowerCase(), expectedHex.toLowerCase());
}

// --- RFC 6238 TOTP MFA (Pure Node crypto, base32 secret) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(length = 20): string {
  const bytes = crypto.randomBytes(length);
  let output = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string, stepOffset = 0): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  const clean = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    if (constantTimeEqual(generateTotpCode(secretBase32, offset), clean)) {
      return true;
    }
  }
  return false;
}

export function generateRecoveryCodes(count = 6): string[] {
  return Array.from({ length: count }, () =>
    crypto.randomBytes(4).toString('hex').toUpperCase().match(/.{4}/g)!.join('-')
  );
}

// --- CSV Formula Injection Neutralization ---
// Neutralizes cells starting with =, +, -, @, \t, \r including after leading whitespace or control characters.
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedLeading = raw.replace(/^[\s\u0000-\u001F]+/, '');
  const isFormulaRisk = /^[=+\-@\t\r]/.test(trimmedLeading) || /^[\t\r]/.test(raw);
  const safe = isFormulaRisk ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

// --- Safe URL validation (blocks javascript: / data: schemes) ---
export function isSafeHttpUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
