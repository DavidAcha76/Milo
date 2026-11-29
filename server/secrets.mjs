import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

export function createSecrets(secret) {
  const key = Buffer.from(hkdfSync('sha256', secret, 'praxis', 'token-encryption', 32));
  return {
    encrypt(text) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return 'v1.' + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
    },
    decrypt(value) {
      if (typeof value !== 'string' || !value.startsWith('v1.')) throw new Error('Unsupported secret format');
      const raw = Buffer.from(value.slice(3), 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    },
  };
}

export const randomToken = () => randomBytes(32).toString('base64url');

export const digest = (value) => createHash('sha256').update(value).digest('hex');

export const challengeFor = (verifier) => createHash('sha256').update(verifier).digest('base64url');
