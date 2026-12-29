import crypto from 'crypto';

export interface MiddlewareRequestLike {
  url: string;
  cookies?: {
    get(name: string): { value: string } | undefined;
  };
  headers?: {
    get(name: string): string | null;
  };
}

export interface MiddlewareResponseLike {
  status: number;
  headers: Record<string, string>;
  redirectUrl?: string;
}

/**
 * Returns JWT signing secret from environment without fallback.
 */
function getMiddlewareJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is missing');
  }
  return secret;
}

/**
 * Safely converts Base64 / Base64URL string to Buffer.
 */
function base64UrlToBuffer(str: string): Buffer {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64');
}

/**
 * Cryptographically verifies JWT signature.
 * Refuses unsigned tokens and invalid signatures.
 */
export function isValidSessionToken(token?: string | null): boolean {
  if (!token) return false;
  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;

  try {
    const secret = getMiddlewareJwtSecret();
    const [headerB64, payloadB64, signatureB64] = parts;
    if (!headerB64 || !payloadB64 || !signatureB64) return false;

    const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
    if (header.alg !== 'HS256') return false;

    const dataToSign = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto.createHmac('sha256', secret).update(dataToSign).digest();
    const actualSig = base64UrlToBuffer(signatureB64);

    if (
      actualSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(actualSig, expectedSig)
    ) {
      return false;
    }

    const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
    if (payload.exp && typeof payload.exp === 'number') {
      const now = Math.floor(Date.now() / 1000);
      if (payload.exp < now) return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Middleware authentication guard for dashboard routes including /bookings, /floor-plan, and /admin.
 * Rejects unauthenticated visits with 401 Unauthorized status and redirects to /login.
 */
export function middleware(req: MiddlewareRequestLike): MiddlewareResponseLike {
  const urlPath = req.url || '';
  const isDashboardRoute =
    urlPath.includes('/bookings') ||
    urlPath.includes('/floor-plan') ||
    urlPath.includes('/admin');

  if (!isDashboardRoute) {
    return {
      status: 200,
      headers: {}
    };
  }

  // Extract session token from cookie or authorization header
  const cookieToken = req.cookies?.get('token')?.value || req.cookies?.get('session')?.value;
  const authHeader = req.headers?.get('authorization') || req.headers?.get('Authorization');
  let bearerToken: string | null = null;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    bearerToken = authHeader.substring(7).trim();
  }

  const token = cookieToken || bearerToken;

  if (!isValidSessionToken(token)) {
    return {
      status: 401,
      headers: {
        'Location': '/login?error=401',
        'WWW-Authenticate': 'Bearer realm="deskflow"'
      },
      redirectUrl: '/login?error=401'
    };
  }

  return {
    status: 200,
    headers: {}
  };
}

export const config = {
  matcher: [
    '/bookings/:path*',
    '/floor-plan/:path*',
    '/admin/:path*',
    '/bookings',
    '/floor-plan',
    '/admin/waitlists'
  ]
};

export default middleware;
