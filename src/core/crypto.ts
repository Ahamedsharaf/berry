// Cryptographic primitives — Node built-in crypto only (OpenSSL). No custom ciphers.
import * as crypto from 'node:crypto';

export interface KdfParams { alg: 'scrypt'; N: number; r: number; p: number; salt: string }
export const DEFAULT_KDF = { N: 2 ** 17, r: 8, p: 1 };

export function newKdf(params = DEFAULT_KDF): KdfParams { return { alg: 'scrypt', ...params, salt: crypto.randomBytes(16).toString('base64') }; }

export function deriveKey(secret: string, kdf: KdfParams): Buffer {
  const pw = Buffer.from(secret.normalize('NFKC'), 'utf8');
  try {
    return crypto.scryptSync(pw, Buffer.from(kdf.salt, 'base64'), 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * 1024 * 1024 + 128 * kdf.N * kdf.r });
  } finally { pw.fill(0); }
}

/** AES-256-GCM. Output layout: version(1)=1 | nonce(12) | tag(16) | ciphertext. Fresh random 96-bit nonce per call. */
export function seal(key: Buffer, plaintext: Buffer | Uint8Array, aad = ''): Buffer {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, nonce);
  if (aad) c.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return Buffer.concat([Buffer.from([1]), nonce, c.getAuthTag(), ct]);
}

export function open(key: Buffer, blob: Buffer | Uint8Array, aad = ''): Buffer {
  const b = Buffer.from(blob.buffer, blob.byteOffset, blob.byteLength);
  if (b.length < 29 || b[0] !== 1) throw new Error('Unsupported or damaged encrypted data');
  const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(1, 13));
  if (aad) d.setAAD(Buffer.from(aad, 'utf8'));
  d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]);
}

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
/** 160-bit recovery key formatted as 8 groups of 4 characters (32 chars × 5 bits). */
export function generateRecoveryKey(): string {
  const bytes = crypto.randomBytes(20); let bits = ''; for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  let s = ''; for (let i = 0; i < 160; i += 5) s += B32[parseInt(bits.slice(i, i + 5), 2)];
  return s.match(/.{4}/g)!.join('-');
}
export function normalizeRecoveryKey(k: string) { return k.toUpperCase().replace(/[^A-Z0-9]/g, ''); }

export function sha256(data: Buffer | Uint8Array | string) { return crypto.createHash('sha256').update(data).digest('hex'); }
export function randomId() { return crypto.randomUUID(); }

/** Constant-time-ish wipe of key material we own. */
export function wipe(b: Buffer | null | undefined) { if (b) b.fill(0); }

export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  let pool = 0; if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10; if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
  const bits = pw.length * Math.log2(Math.max(pool, 1));
  const score = (bits < 35 ? 0 : bits < 50 ? 1 : bits < 65 ? 2 : bits < 85 ? 3 : 4) as 0 | 1 | 2 | 3 | 4;
  return { score, label: ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'][score] };
}
