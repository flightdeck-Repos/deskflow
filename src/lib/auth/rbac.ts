import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

export type UserRole = 'employee' | 'workplace_manager' | 'workplace_admin';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Returns the JWT signing secret from environment.
 * Throws an error if JWT_SECRET is not configured.
 */
export function getJwtSecret(): string {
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
 * Cryptographically verifies HMAC-SHA256 JWT signature against JWT_SECRET.
 * Refuses unsigned tokens (alg 'none' or missing signature).
 */
export function verifyJwtSignature(token: string): any {
  const secret = getJwtSecret();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT: must consist of 3 segments');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new Error('Malformed JWT: header, payload, or signature segment is empty');
  }

  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
  if (header.alg !== 'HS256') {
    throw new Error(`Unsupported algorithm: ${header.alg}`);
  }

  const dataToSign = `${headerB64}.${payloadB64}`;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(dataToSign)
    .digest();

  const actualSignature = base64UrlToBuffer(signatureB64);
  if (
    actualSignature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(actualSignature, expectedSignature)
  ) {
    throw new Error('Invalid JWT signature');
  }

  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));

  if (payload.exp && typeof payload.exp === 'number') {
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) {
      throw new Error('Token has expired');
    }
  }

  return payload;
}

/**
 * Validates Bearer authentication token from Authorization header.
 * Checks signature of every JWT with secret from environment and refuses unsigned tokens.
 * Returns 401 Unauthorized if token is missing or invalid.
 */
export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: missing or invalid token' });
    return;
  }

  const token = authHeader.substring(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: missing or invalid token' });
    return;
  }

  try {
    const payload = verifyJwtSignature(token);
    let assignedRole: UserRole = 'employee';
    if (payload.role === 'workplace_admin') {
      assignedRole = 'workplace_admin';
    } else if (payload.role === 'workplace_manager') {
      assignedRole = 'workplace_manager';
    }

    req.user = {
      id: payload.sub || payload.id || 'usr_default',
      name: payload.name || 'Anonymous User',
      email: payload.email || 'user@example.com',
      role: assignedRole
    };
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: invalid token signature or payload' });
  }
}

/**
 * Middleware generator enforcing specific role requirements.
 * Rejects unauthorized roles with 403 Forbidden.
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden: insufficient role privileges' });
      return;
    }

    next();
  };
}
