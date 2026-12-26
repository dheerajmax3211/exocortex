import crypto from 'crypto';

const PREFIX = 'enc:v1:';

function deriveEncryptionKey(secretOverride?: string): Buffer {
  const rawSecret =
    secretOverride ||
    (process.env.CALENDAR_TOKEN_ENCRYPTION_KEY || '').trim() ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!rawSecret) {
    throw new Error(
      'CALENDAR_TOKEN_ENCRYPTION_KEY (or SUPABASE_SERVICE_ROLE_KEY) must be configured to encrypt OAuth tokens at rest.'
    );
  }
  return crypto
    .createHash('sha256')
    .update(`exocortex:oauth-token-aes256gcm:v1:${rawSecret}`, 'utf8')
    .digest();
}

/**
 * Encrypts sensitive OAuth access/refresh tokens with AES-256-GCM before storing in Postgres.
 */
export function encryptSecretToken(plaintext: string, secretOverride?: string): string {
  if (!plaintext) return '';
  if (plaintext.startsWith(PREFIX)) return plaintext;
  const key = deriveEncryptionKey(secretOverride);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM encrypted OAuth tokens (transparently passing through any legacy plaintext
 * values so upgrades never break existing rows).
 */
export function decryptSecretToken(stored: string, secretOverride?: string): string {
  if (!stored) return '';
  if (!stored.startsWith(PREFIX)) return stored;
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted token format.');
  }
  const [ivHex, tagHex, cipherHex] = parts;
  const key = deriveEncryptionKey(secretOverride);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
