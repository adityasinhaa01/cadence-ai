import crypto from 'node:crypto';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@cadence/shared';

// Small, local denylist of extremely common / compromised passwords.
// Checked in-process with zero external network calls or password exposure.
const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '00000000',
  '11111111',
  'password',
  'password1',
  'password123',
  'password1234',
  'passw0rd',
  'qwerty123',
  'qwertyuiop',
  'letmein1',
  'letmein123',
  'welcome1',
  'welcome123',
  'admin123',
  'admin1234',
  'administrator',
  'iloveyou',
  'iloveyou1',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'dragon12',
  'monkey123',
  'trustno1',
  'abc12345',
  'abcd1234',
  'cadence1',
  'cadence123',
  'changeme',
  'secret123',
  'P@ssw0rd',
  'p@ssw0rd',
]);

// Precomputed dummy hash (scrypt, salt:derived) used when verifying nonexistent users
// so response timing does not trivially distinguish registered vs unregistered emails.
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_DERIVED = crypto.scryptSync('cadence-dummy-timing-equalizer', DUMMY_SALT, 64).toString('hex');
export const DUMMY_PASSWORD_HASH = `${DUMMY_SALT}:${DUMMY_DERIVED}`;

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 };

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

export function validateNewPassword(password: string): PasswordValidationResult {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password must be a string.' };
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      valid: false,
      error: `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`,
    };
  }
  const normalized = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(normalized) || COMMON_PASSWORDS.has(password)) {
    return {
      valid: false,
      error: 'This password is too common. Please choose a stronger passphrase.',
    };
  }
  if (/^(.)\1+$/.test(password)) {
    return {
      valid: false,
      error: 'Password cannot consist of a single repeated character.',
    };
  }
  return { valid: true };
}

export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPasswordAsync(password: string, stored: string): Promise<boolean> {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  let keyBuf: Buffer;
  try {
    keyBuf = Buffer.from(keyHex, 'hex');
  } catch {
    return false;
  }
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}
