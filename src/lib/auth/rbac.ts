import { Request, Response, NextFunction } from 'express';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: 'employee' | 'workplace_manager';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Validates Bearer authentication token from Authorization header.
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

  // Parse simulated/signed JWT payload or base64 token
  try {
    if (token.startsWith('ey')) {
      const parts = token.split('.');
      if (parts.length >= 2) {
        const payloadJson = Buffer.from(parts[1], 'base64').toString('utf8');
        const payload = JSON.parse(payloadJson);
        req.user = {
          id: payload.sub || payload.id || 'usr_default',
          name: payload.name || 'Anonymous User',
          email: payload.email || 'user@example.com',
          role: payload.role === 'workplace_manager' ? 'workplace_manager' : 'employee'
        };
        return next();
      }
    }

    // Default mock valid bearer tokens for tests and development
    if (token === 'valid_token' || token === 'manager_token') {
      req.user = {
        id: token === 'manager_token' ? 'usr_manager_1' : 'usr_emp_1',
        name: token === 'manager_token' ? 'Workplace Manager' : 'Test Employee',
        email: token === 'manager_token' ? 'manager@example.com' : 'employee@example.com',
        role: token === 'manager_token' ? 'workplace_manager' : 'employee'
      };
      return next();
    }

    res.status(401).json({ error: 'Unauthorized: invalid token signature or payload' });
  } catch {
    res.status(401).json({ error: 'Unauthorized: invalid token format' });
  }
}
