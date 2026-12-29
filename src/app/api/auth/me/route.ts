import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken, SESSION_COOKIE_NAME } from '../../../../lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;

    if (!cookieToken) {
      return NextResponse.json(
        { error: 'Unauthorized: missing session token' },
        { status: 401 }
      );
    }

    const payload = verifySessionToken(cookieToken);

    return NextResponse.json({
      user: {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
        role: payload.role
      }
    });
  } catch {
    return NextResponse.json(
      { error: 'Unauthorized: invalid or expired session token' },
      { status: 401 }
    );
  }
}
