import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  verifySessionToken
} from './lib/auth/session';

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
 * Validates a session token using HMAC-SHA256 signature verification.
 * Strictly forbids hardcoded bypass tokens such as 'valid_token', 'admin_token',
 * 'token', or 'mock_token', empty tokens, and expired tokens.
 */
export function isValidSessionToken(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (
    trimmed === 'valid_token' ||
    trimmed === 'admin_token' ||
    trimmed === 'token' ||
    trimmed === 'mock_token'
  ) {
    return false;
  }

  try {
    verifySessionToken(trimmed);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether a given pathname represents a protected route.
 */
export function isProtectedPath(pathname: string): boolean {
  return (
    pathname.startsWith('/floor-plan') ||
    pathname.startsWith('/bookings') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/waitlist') ||
    pathname.startsWith('/api/workspace')
  );
}

/**
 * Evaluates middleware authentication and redirection logic for a request-like object.
 */
export function handleMiddleware(req: MiddlewareRequestLike): MiddlewareResponseLike {
  const urlPath = req.url || '';
  let pathname = urlPath;
  let origin = 'http://localhost:3000';

  if (urlPath.startsWith('http://') || urlPath.startsWith('https://')) {
    try {
      const parsed = new URL(urlPath);
      pathname = parsed.pathname;
      origin = parsed.origin;
    } catch {
      pathname = urlPath;
    }
  }

  // Extract session token from deskflow_session cookie
  const cookieToken =
    req.cookies?.get(SESSION_COOKIE_NAME)?.value ||
    req.cookies?.get('token')?.value ||
    req.cookies?.get('session')?.value;

  // Extract token from Authorization header if present
  const authHeader = req.headers?.get('authorization') || req.headers?.get('Authorization');
  let bearerToken: string | null = null;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    bearerToken = authHeader.substring(7).trim();
  }

  // Check for tampered/hardcoded 'valid_token' header directly
  const explicitValidTokenHeader =
    req.headers?.get('valid_token') ||
    req.headers?.get('x-valid-token') ||
    req.headers?.get('x-auth-token');

  const tokenCandidate = cookieToken || bearerToken;
  const hasTamperedOrBypassHeader =
    explicitValidTokenHeader === 'valid_token' ||
    bearerToken === 'valid_token' ||
    cookieToken === 'valid_token';

  const authenticated = !hasTamperedOrBypassHeader && isValidSessionToken(tokenCandidate);

  // Root path redirection:
  // Unauthenticated visitors requesting '/' redirect to '/login'.
  // Authenticated visitors requesting '/' redirect to '/floor-plan'.
  if (pathname === '/' || pathname === '') {
    if (authenticated) {
      return {
        status: 307,
        headers: { Location: '/floor-plan' },
        redirectUrl: '/floor-plan'
      };
    }
    return {
      status: 307,
      headers: { Location: '/login' },
      redirectUrl: '/login'
    };
  }

  // Protected route interception:
  if (isProtectedPath(pathname)) {
    if (!authenticated) {
      return {
        status: 401,
        headers: {
          Location: '/login',
          'WWW-Authenticate': 'Bearer realm="deskflow"'
        },
        redirectUrl: '/login'
      };
    }
  }

  return {
    status: 200,
    headers: {}
  };
}

/**
 * Next.js Edge/Server Middleware.
 * Compatible with NextRequest / NextResponse as well as MiddlewareRequestLike.
 */
export function middleware(req: NextRequest | MiddlewareRequestLike) {
  const result = handleMiddleware(req as MiddlewareRequestLike);

  // If running in a true NextRequest runtime environment
  if (typeof NextResponse !== 'undefined' && 'next' in NextResponse) {
    const urlStr = req.url || 'http://localhost:3000/';
    const baseOrigin = urlStr.startsWith('http')
      ? new URL(urlStr).origin
      : 'http://localhost:3000';

    if (result.status === 307 && result.redirectUrl) {
      return NextResponse.redirect(new URL(result.redirectUrl, baseOrigin));
    }

    if (result.status === 401) {
      // In Next.js middleware, unauthenticated protected route access redirects to /login
      // while returning HTTP 401 status header semantics
      const response = NextResponse.redirect(new URL('/login', baseOrigin), {
        status: 307
      });
      response.headers.set('WWW-Authenticate', 'Bearer realm="deskflow"');
      return response;
    }

    return NextResponse.next();
  }

  return result;
}

export const config = {
  matcher: [
    '/',
    '/floor-plan/:path*',
    '/bookings/:path*',
    '/admin/:path*',
    '/waitlist/:path*',
    '/api/workspace/:path*'
  ]
};

export default middleware;
