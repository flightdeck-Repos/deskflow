import { NextRequest, NextResponse } from 'next/server';
import {
  middleware,
  handleMiddleware,
  isValidSessionToken,
  isProtectedPath,
  MiddlewareRequestLike
} from '../src/middleware';
import {
  signSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS
} from '../src/lib/auth/session';

describe('S4: Route Protection Middleware and Dynamic Start Page Redirection', () => {
  const TEST_SECRET = 'test_deskflow_hmac_secret_key_minimum_32_bytes_long!';

  beforeAll(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
  });

  function createValidCookieToken(role = 'employee'): string {
    return signSessionToken(
      {
        id: 'usr-demo-test-1',
        email: 'employee@deskflow.local',
        name: 'Demo Employee',
        role
      },
      TEST_SECRET
    );
  }

  // Acceptance criterion 1: Unit tests to write first
  test('Verify middleware redirects root path / to /login when no session cookie is present and to /floor-plan when a valid session cookie is present.', () => {
    // 1. Unauthenticated request to /
    const unauthReq: MiddlewareRequestLike = {
      url: 'http://localhost:3000/',
      cookies: {
        get: (_name: string) => undefined
      },
      headers: {
        get: (_name: string) => null
      }
    };

    const unauthResult = handleMiddleware(unauthReq);
    expect(unauthResult.status).toBe(307);
    expect(unauthResult.redirectUrl).toBe('/login');
    expect(unauthResult.headers.Location).toBe('/login');

    // 2. Authenticated request to / with valid session cookie
    const validToken = createValidCookieToken();
    const authReq: MiddlewareRequestLike = {
      url: 'http://localhost:3000/',
      cookies: {
        get: (name: string) =>
          name === SESSION_COOKIE_NAME ? { value: validToken } : undefined
      },
      headers: {
        get: (_name: string) => null
      }
    };

    const authResult = handleMiddleware(authReq);
    expect(authResult.status).toBe(307);
    expect(authResult.redirectUrl).toBe('/floor-plan');
    expect(authResult.headers.Location).toBe('/floor-plan');
  });

  // Acceptance criterion 1: Given an unauthenticated visitor requesting /, When intercepted by middleware, Then the request is redirected to /login.
  test('Given an unauthenticated visitor requesting /, When intercepted by middleware, Then the request is redirected to /login.', () => {
    const req: MiddlewareRequestLike = {
      url: '/',
      cookies: {
        get: () => undefined
      },
      headers: {
        get: () => null
      }
    };

    const res = handleMiddleware(req);
    expect(res.status).toBe(307);
    expect(res.redirectUrl).toBe('/login');

    // Verify through NextRequest adapter
    const nextReq = new NextRequest('http://localhost:3000/');
    const nextRes = middleware(nextReq) as NextResponse;
    expect(nextRes).toBeDefined();
    expect(nextRes.headers.get('Location')).toContain('/login');
  });

  // Acceptance criterion 2: Given an authenticated user with a valid signed session requesting /, When intercepted by middleware, Then the request is redirected to /floor-plan.
  test('Given an authenticated user with a valid signed session requesting /, When intercepted by middleware, Then the request is redirected to /floor-plan.', () => {
    const validToken = createValidCookieToken('workplace_manager');
    const req: MiddlewareRequestLike = {
      url: 'http://localhost:3000/',
      cookies: {
        get: (name: string) =>
          name === SESSION_COOKIE_NAME ? { value: validToken } : undefined
      },
      headers: {
        get: () => null
      }
    };

    const res = handleMiddleware(req);
    expect(res.status).toBe(307);
    expect(res.redirectUrl).toBe('/floor-plan');

    // Verify through NextRequest adapter
    const nextReq = new NextRequest('http://localhost:3000/', {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${validToken}`
      }
    });
    const nextRes = middleware(nextReq) as NextResponse;
    expect(nextRes).toBeDefined();
    expect(nextRes.headers.get('Location')).toContain('/floor-plan');
  });

  // Acceptance criterion 3: Given a request presenting a tampered cookie or 'valid_token' header, When accessing protected routes, Then the user is redirected to /login or denied with HTTP 401.
  test("Given a request presenting a tampered cookie or 'valid_token' header, When accessing protected routes, Then the user is redirected to /login or denied with HTTP 401.", () => {
    const protectedPaths = [
      '/floor-plan',
      '/bookings',
      '/admin/waitlists',
      '/waitlist',
      '/api/workspace'
    ];

    for (const path of protectedPaths) {
      // 1. Tampered session cookie
      const validToken = createValidCookieToken();
      const tamperedCookie = validToken.substring(0, validToken.length - 8) + 'badsign!';

      const tamperedCookieReq: MiddlewareRequestLike = {
        url: `http://localhost:3000${path}`,
        cookies: {
          get: (name: string) =>
            name === SESSION_COOKIE_NAME ? { value: tamperedCookie } : undefined
        },
        headers: {
          get: () => null
        }
      };

      const tamperedRes = handleMiddleware(tamperedCookieReq);
      expect(tamperedRes.status).toBe(401);
      expect(tamperedRes.redirectUrl).toBe('/login');

      // 2. Hardcoded bypass cookie 'valid_token'
      const hardcodedCookieReq: MiddlewareRequestLike = {
        url: `http://localhost:3000${path}`,
        cookies: {
          get: (name: string) =>
            name === SESSION_COOKIE_NAME ? { value: 'valid_token' } : undefined
        },
        headers: {
          get: () => null
        }
      };

      const hardcodedRes = handleMiddleware(hardcodedCookieReq);
      expect(hardcodedRes.status).toBe(401);
      expect(hardcodedRes.redirectUrl).toBe('/login');

      // 3. 'valid_token' header bypass attempt
      const bypassHeaderReq: MiddlewareRequestLike = {
        url: `http://localhost:3000${path}`,
        cookies: {
          get: () => undefined
        },
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'valid_token' ? 'valid_token' : null
        }
      };

      const bypassHeaderRes = handleMiddleware(bypassHeaderReq);
      expect(bypassHeaderRes.status).toBe(401);
      expect(bypassHeaderRes.redirectUrl).toBe('/login');

      // 4. Authorization Bearer header presenting 'valid_token'
      const bearerBypassReq: MiddlewareRequestLike = {
        url: `http://localhost:3000${path}`,
        cookies: {
          get: () => undefined
        },
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'authorization' ? 'Bearer valid_token' : null
        }
      };

      const bearerBypassRes = handleMiddleware(bearerBypassReq);
      expect(bearerBypassRes.status).toBe(401);
      expect(bearerBypassRes.redirectUrl).toBe('/login');

      // NextRequest environment test for tampered cookie
      const nextReq = new NextRequest(`http://localhost:3000${path}`, {
        headers: {
          Cookie: `${SESSION_COOKIE_NAME}=${tamperedCookie}`
        }
      });
      const nextRes = middleware(nextReq) as NextResponse;
      expect(nextRes).toBeDefined();
      expect(nextRes.headers.get('Location')).toContain('/login');
    }
  });

  test('Protected paths allow access with a genuine cryptographically signed session token', () => {
    const validToken = createValidCookieToken();
    const req: MiddlewareRequestLike = {
      url: 'http://localhost:3000/floor-plan',
      cookies: {
        get: (name: string) =>
          name === SESSION_COOKIE_NAME ? { value: validToken } : undefined
      },
      headers: {
        get: () => null
      }
    };

    const res = handleMiddleware(req);
    expect(res.status).toBe(200);

    const nextReq = new NextRequest('http://localhost:3000/floor-plan', {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${validToken}`
      }
    });
    const nextRes = middleware(nextReq) as NextResponse;
    expect(nextRes).toBeDefined();
    // In Next.js middleware, NextResponse.next() returns 200 without redirect Location
    expect(nextRes.headers.get('Location')).toBeNull();
  });

  test('isValidSessionToken rejects expired tokens and empty values', () => {
    expect(isValidSessionToken('')).toBe(false);
    expect(isValidSessionToken(null)).toBe(false);
    expect(isValidSessionToken(undefined)).toBe(false);
    expect(isValidSessionToken('valid_token')).toBe(false);
    expect(isValidSessionToken('admin_token')).toBe(false);
    expect(isValidSessionToken('token')).toBe(false);
    expect(isValidSessionToken('mock_token')).toBe(false);

    // Expired token
    const now = Math.floor(Date.now() / 1000);
    const expiredToken = signSessionToken(
      {
        id: 'usr-1',
        email: 'emp@test.local',
        name: 'Emp',
        role: 'employee'
      },
      TEST_SECRET
    );
    // Tampered payload with expired timestamp cannot pass signature check
    const parts = expiredToken.split('.');
    const decodedPayload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    decodedPayload.exp = now - 1000;
    const tamperedPayloadB64 = Buffer.from(JSON.stringify(decodedPayload)).toString('base64url');
    const expiredTampered = `${parts[0]}.${tamperedPayloadB64}.${parts[2]}`;

    expect(isValidSessionToken(expiredTampered)).toBe(false);
  });

  test('isProtectedPath accurately identifies protected workspaces', () => {
    expect(isProtectedPath('/floor-plan')).toBe(true);
    expect(isProtectedPath('/floor-plan/subview')).toBe(true);
    expect(isProtectedPath('/bookings')).toBe(true);
    expect(isProtectedPath('/bookings/my-bookings')).toBe(true);
    expect(isProtectedPath('/admin')).toBe(true);
    expect(isProtectedPath('/admin/waitlists')).toBe(true);
    expect(isProtectedPath('/waitlist')).toBe(true);
    expect(isProtectedPath('/api/workspace')).toBe(true);

    expect(isProtectedPath('/login')).toBe(false);
    expect(isProtectedPath('/api/auth/login')).toBe(false);
    expect(isProtectedPath('/')).toBe(false);
  });
});
