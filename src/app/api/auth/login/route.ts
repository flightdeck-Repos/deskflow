import { NextRequest, NextResponse } from 'next/server';
import { query } from '../../../../lib/db/pool';
import { verifyPassword } from '../../../../lib/auth/passwords';
import {
  signSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS
} from '../../../../lib/auth/session';

export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    const { email, password } = body || {};

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (trimmedEmail.length > 255 || password.length > 128) {
      return NextResponse.json({ error: 'Input exceeds maximum allowed length' }, { status: 400 });
    }

    // Parameterized SQL query for user
    const userRes = await query(
      `SELECT id, email, password_hash, name, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1;`,
      [trimmedEmail]
    );

    if (userRes.rows.length === 0) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const user = userRes.rows[0];
    const isPasswordValid = await verifyPassword(password, user.password_hash);
    if (!isPasswordValid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const sessionUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    };

    const token = signSessionToken(sessionUser);

    const isProduction = process.env.NODE_ENV === 'production';
    const response = NextResponse.json({
      success: true,
      user: sessionUser
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: isProduction || process.env.COOKIE_SECURE === 'true' || true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS
    });

    return response;
  } catch (err: any) {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
