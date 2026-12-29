import crypto from 'crypto';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
  exp: number; // UNIX epoch timestamp in seconds
  iat: number; // Issued at timestamp in seconds
}

export const SESSION_COOKIE_NAME = 'deskflow_session';
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60; // 8 hours in seconds (28800)

/**
 * Retrieves the cryptographic secret for HMAC-SHA256 session signing.
 * Throws an error if no secret is configured in the environment.
 */
export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('SESSION_SECRET or JWT_SECRET environment variable is missing');
  }
  return secret;
}

/**
 * URL-safe Base64 encoding.
 */
function toBase64Url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * URL-safe Base64 decoding.
 */
function fromBase64Url(input: string): Buffer {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64');
}

/**
 * Generates a cryptographically signed HMAC-SHA256 session token with an 8-hour expiry.
 */
export function signSessionToken(user: SessionUser, customSecret?: string): string {
  const secret = customSecret || getSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const exp = now + SESSION_MAX_AGE_SECONDS;

  const header = {
    alg: 'HS256',
    typ: 'JWT'
  };

  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    iat: now,
    exp
  };

  const headerB64 = toBase64Url(JSON.stringify(header));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const dataToSign = `${headerB64}.${payloadB64}`;

  const signature = crypto
    .createHmac('sha256', secret)
    .update(dataToSign)
    .digest();

  const signatureB64 = toBase64Url(signature);

  return `${headerB64}.${payloadB64}.${signatureB64}`;
}

/**
 * Cryptographically verifies an HMAC-SHA256 session token.
 * Strictly forbids hardcoded bypass tokens such as 'valid_token', empty tokens,
 * or tokens that fail signature verification or have expired.
 */
export function verifySessionToken(token?: string | null, customSecret?: string): SessionPayload {
  if (!token || typeof token !== 'string') {
    throw new Error('Session token is missing or empty');
  }

  const trimmed = token.trim();

  // Strict check: forbid hardcoded bypass strings
  if (
    trimmed === 'valid_token' ||
    trimmed === 'admin_token' ||
    trimmed === 'token' ||
    trimmed === 'mock_token'
  ) {
    throw new Error('Invalid token: hardcoded bypass tokens are forbidden');
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed session token: must have 3 segments');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new Error('Malformed session token: empty segment');
  }

  let header: any;
  try {
    header = JSON.parse(fromBase64Url(headerB64).toString('utf8'));
  } catch {
    throw new Error('Invalid token header');
  }

  if (header.alg !== 'HS256') {
    throw new Error(`Unsupported token algorithm: ${header.alg}`);
  }

  const secret = customSecret || getSessionSecret();
  const dataToSign = `${headerB64}.${payloadB64}`;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(dataToSign)
    .digest();

  let actualSignature: Buffer;
  try {
    actualSignature = fromBase64Url(signatureB64);
  } catch {
    throw new Error('Invalid token signature encoding');
  }

  if (
    actualSignature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(actualSignature, expectedSignature)
  ) {
    throw new Error('Session token signature verification failed');
  }

  let payload: SessionPayload;
  try {
    payload = JSON.parse(fromBase64Url(payloadB64).toString('utf8'));
  } catch {
    throw new Error('Invalid token payload');
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && typeof payload.exp === 'number' && payload.exp < now) {
    throw new Error('Session token has expired');
  }

  return payload;
}

/**
 * Builds the Set-Cookie string for deskflow_session cookie.
 * Flags: HttpOnly, Secure (in production/configured), SameSite=Lax, Max-Age=28800, Path=/
 */
export function buildSessionCookie(token: string): string {
  const isProduction = process.env.NODE_ENV === 'production';
  // Include Secure flag unless explicitly disabled for local testing
  const secureFlag = isProduction || process.env.COOKIE_SECURE === 'true' || true;
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; HttpOnly; ${secureFlag ? 'Secure; ' : ''}SameSite=Lax`;
}

/**
 * Builds the Set-Cookie string to clear deskflow_session on logout.
 */
export function buildLogoutCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax`;
}
