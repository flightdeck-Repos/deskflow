import { Router, Request, Response } from 'express';
import { query } from '../lib/db/pool';
import { verifyPassword } from '../lib/auth/passwords';
import {
  signSessionToken,
  verifySessionToken,
  buildSessionCookie,
  buildLogoutCookie,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS
} from '../lib/auth/session';

/**
 * Helper to parse cookies from the request Cookie header.
 */
export function parseRequestCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const key = pair.substring(0, idx).trim();
      const val = pair.substring(idx + 1).trim();
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

export function createAuthRouter(): Router {
  const router = Router();

  /**
   * POST /api/auth/login
   * Validates user credentials against PostgreSQL, verifies password hash,
   * and issues an 8-hour HttpOnly Secure deskflow_session cookie.
   */
  router.post('/login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};

      // Input validation
      if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }

      const trimmedEmail = email.trim().toLowerCase();
      if (trimmedEmail.length > 255 || password.length > 128) {
        res.status(400).json({ error: 'Input exceeds maximum allowed length' });
        return;
      }

      // Query user by email using parameterized SQL
      const userRes = await query(
        `SELECT id, email, password_hash, name, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1;`,
        [trimmedEmail]
      );

      if (userRes.rows.length === 0) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const user = userRes.rows[0];

      // Verify bcrypt password hash
      const isValid = await verifyPassword(password, user.password_hash);
      if (!isValid) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      // Generate HMAC-SHA256 session token
      const sessionUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      };

      const token = signSessionToken(sessionUser);

      // Set deskflow_session HttpOnly Secure cookie
      const isProduction = process.env.NODE_ENV === 'production';
      res.cookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        secure: isProduction || process.env.COOKIE_SECURE === 'true' || true,
        sameSite: 'lax',
        maxAge: SESSION_MAX_AGE_SECONDS * 1000,
        path: '/'
      });

      // Also set raw header to ensure Set-Cookie is emitted predictably across environments
      res.setHeader('Set-Cookie', buildSessionCookie(token));

      res.status(200).json({
        success: true,
        user: sessionUser
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * POST /api/auth/logout
   * Clears the deskflow_session cookie and returns HTTP 200.
   */
  router.post('/logout', (_req: Request, res: Response) => {
    try {
      res.setHeader('Set-Cookie', buildLogoutCookie());
      res.clearCookie(SESSION_COOKIE_NAME, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax'
      });

      res.status(200).json({
        success: true,
        message: 'Signed out successfully'
      });
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * GET /api/auth/me
   * Returns current authenticated user profile from verified deskflow_session cookie.
   * Denies access with 401 Unauthorized if missing, expired, or invalid.
   */
  router.get('/me', async (req: Request, res: Response) => {
    try {
      const cookieHeader = req.headers.cookie;
      const cookies = parseRequestCookies(cookieHeader);
      const token = cookies[SESSION_COOKIE_NAME];

      if (!token) {
        res.status(401).json({ error: 'Unauthorized: missing session token' });
        return;
      }

      const payload = verifySessionToken(token);

      res.status(200).json({
        user: {
          id: payload.sub,
          email: payload.email,
          name: payload.name,
          role: payload.role
        }
      });
    } catch {
      res.status(401).json({ error: 'Unauthorized: invalid or expired session token' });
    }
  });

  return router;
}

export default createAuthRouter;
