import request from 'supertest';
import { createApp } from '../src/app';
import { hashPassword } from '../src/lib/auth/passwords';
import {
  signSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS
} from '../src/lib/auth/session';
import { NextRequest } from 'next/server';
import { POST as nextLoginHandler } from '../src/app/api/auth/login/route';
import { POST as nextLogoutHandler } from '../src/app/api/auth/logout/route';
import { GET as nextMeHandler } from '../src/app/api/auth/me/route';

jest.mock('../src/lib/db/pool', () => {
  const mClient = {
    query: jest.fn(),
    release: jest.fn()
  };
  const mPool = {
    connect: jest.fn().mockResolvedValue(mClient),
    query: jest.fn(),
    on: jest.fn(),
    end: jest.fn().mockResolvedValue(undefined)
  };
  return {
    getPool: jest.fn(() => mPool),
    query: jest.fn(),
    closePool: jest.fn().mockResolvedValue(undefined)
  };
});

describe('S3: Session Management and Authentication API Endpoints', () => {
  const TEST_SECRET = 'super_secret_deskflow_hmac_sha256_key_at_least_32_bytes!';
  const DEMO_EMAIL = 'employee@deskflow.local';
  const DEMO_PASSWORD = 'EmployeePassword123!';
  let DEMO_HASH: string;
  let app: any;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
    DEMO_HASH = await hashPassword(DEMO_PASSWORD);
  });

  beforeEach(() => {
    const { query: mockQuery } = jest.requireMock('../src/lib/db/pool');
    mockQuery.mockReset();

    // Default mock: return demo user when querying by email
    mockQuery.mockImplementation(async (sql: string, params: any[]) => {
      if (sql.includes('SELECT id, email, password_hash, name, role FROM users')) {
        const queryEmail = params?.[0];
        if (queryEmail && queryEmail.toLowerCase() === DEMO_EMAIL.toLowerCase()) {
          return {
            rows: [
              {
                id: 'usr-demo-uuid-1',
                email: DEMO_EMAIL,
                password_hash: DEMO_HASH,
                name: 'Demo Employee',
                role: 'employee'
              }
            ]
          };
        }
      }
      return { rows: [] };
    });

    app = createApp();
  });

  describe('Criterion 1: POST /api/auth/login issue signed 8-hour HttpOnly cookie', () => {
    test('Verify POST /api/auth/login issues a cryptographically signed cookie that passes signature verification and expires in 8 hours.', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: DEMO_EMAIL,
          password: DEMO_PASSWORD
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.email).toBe(DEMO_EMAIL);
      expect(res.body.user.role).toBe('employee');

      // Check Set-Cookie header
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const sessionCookieStr = Array.isArray(cookies)
        ? cookies.find((c: string) => c.startsWith(`${SESSION_COOKIE_NAME}=`))
        : cookies;
      expect(sessionCookieStr).toBeDefined();

      // Check cookie flags
      expect(sessionCookieStr).toContain('HttpOnly');
      expect(sessionCookieStr).toContain('Secure');
      expect(sessionCookieStr).toContain('SameSite=Lax');
      expect(sessionCookieStr).toContain(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);

      // Extract the raw token from the cookie
      const match = sessionCookieStr?.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
      const token = match ? match[1] : '';
      expect(token).toBeTruthy();

      // Verify the token cryptographically
      const payload = verifySessionToken(token, TEST_SECRET);
      expect(payload.email).toBe(DEMO_EMAIL);
      expect(payload.role).toBe('employee');

      // Verify expiration is approximately 8 hours (28800 seconds) from now
      const now = Math.floor(Date.now() / 1000);
      expect(payload.exp).toBeGreaterThan(now + 28700);
      expect(payload.exp).toBeLessThanOrEqual(now + 28800);
    });

    test('Next.js route POST /api/auth/login sets the 8-hour deskflow_session cookie', async () => {
      const nextReq = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD })
      });

      const response = await nextLoginHandler(nextReq);
      expect(response.status).toBe(200);

      const cookie = response.cookies.get(SESSION_COOKIE_NAME);
      expect(cookie).toBeDefined();
      expect(cookie?.value).toBeDefined();
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.maxAge).toBe(SESSION_MAX_AGE_SECONDS);

      const payload = verifySessionToken(cookie?.value, TEST_SECRET);
      expect(payload.email).toBe(DEMO_EMAIL);
    });
  });

  describe('Criterion 2: Access denied with HTTP 401 Unauthorized for invalid password or hardcoded tokens', () => {
    test("Given an invalid password or hardcoded token like 'valid_token', When authenticating or calling GET /api/auth/me, Then access is denied with HTTP 401 Unauthorized.", async () => {
      // 1. Invalid password login
      const invalidPassRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: DEMO_EMAIL,
          password: 'IncorrectPassword999!'
        });
      expect(invalidPassRes.status).toBe(401);
      expect(invalidPassRes.body.error).toMatch(/Invalid email or password/i);

      // 2. Non-existent user login
      const unknownUserRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'unknown@deskflow.local',
          password: 'SomePassword123!'
        });
      expect(unknownUserRes.status).toBe(401);

      // 3. GET /api/auth/me with hardcoded bypass token 'valid_token'
      const bypassRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${SESSION_COOKIE_NAME}=valid_token`);
      expect(bypassRes.status).toBe(401);
      expect(bypassRes.body.error).toMatch(/Unauthorized/i);

      // 4. GET /api/auth/me with other hardcoded bypass tokens
      const adminBypassRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${SESSION_COOKIE_NAME}=admin_token`);
      expect(adminBypassRes.status).toBe(401);

      // 5. GET /api/auth/me with tampered signature
      const validToken = signSessionToken({
        id: 'usr-1',
        email: 'test@example.com',
        name: 'Test',
        role: 'employee'
      });
      const tamperedToken = validToken.substring(0, validToken.length - 5) + 'xxxxx';

      const tamperedRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${SESSION_COOKIE_NAME}=${tamperedToken}`);
      expect(tamperedRes.status).toBe(401);

      // 6. Next.js GET /api/auth/me handler rejects 'valid_token'
      const nextReqBypass = new NextRequest('http://localhost:3000/api/auth/me', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=valid_token` }
      });
      const nextMeResponse = await nextMeHandler(nextReqBypass);
      expect(nextMeResponse.status).toBe(401);
    });

    test('GET /api/auth/me succeeds with a genuine cryptographically signed token', async () => {
      const validToken = signSessionToken({
        id: 'usr-demo-uuid-1',
        email: DEMO_EMAIL,
        name: 'Demo Employee',
        role: 'employee'
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${SESSION_COOKIE_NAME}=${validToken}`);

      expect(res.status).toBe(200);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.email).toBe(DEMO_EMAIL);
      expect(res.body.user.role).toBe('employee');

      // Next.js Route Handler check
      const nextReq = new NextRequest('http://localhost:3000/api/auth/me', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${validToken}` }
      });
      const nextRes = await nextMeHandler(nextReq);
      expect(nextRes.status).toBe(200);
      const data = await nextRes.json();
      expect(data.user.email).toBe(DEMO_EMAIL);
    });
  });

  describe('Criterion 3: POST /api/auth/logout clears cookie and returns 200', () => {
    test('Given a call to POST /api/auth/logout, When received, Then the deskflow_session cookie is cleared and HTTP 200 is returned.', async () => {
      const res = await request(app).post('/api/auth/logout');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/Signed out successfully/i);

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const logoutCookie = Array.isArray(cookies)
        ? cookies.find((c: string) => c.startsWith(`${SESSION_COOKIE_NAME}=`))
        : cookies;

      expect(logoutCookie).toBeDefined();
      expect(logoutCookie).toContain('Max-Age=0');
      expect(logoutCookie).toMatch(/Expires=Thu, 01 Jan 1970/i);

      // Test Next.js logout handler
      const nextRes = await nextLogoutHandler();
      expect(nextRes.status).toBe(200);
      const clearedCookie = nextRes.cookies.get(SESSION_COOKIE_NAME);
      expect(clearedCookie?.maxAge).toBe(0);
    });
  });
});
