import { NextRequest, NextResponse } from 'next/server';
import { query } from '../../../lib/db/pool';
import { verifySessionToken, SESSION_COOKIE_NAME } from '../../../lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    // 1. Authenticate user from session cookie or Authorization Bearer header
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
    let bearerToken: string | null = null;
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      bearerToken = authHeader.substring(7).trim();
    }

    const token = cookieToken || bearerToken;
    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized: missing session token' },
        { status: 401 }
      );
    }

    try {
      verifySessionToken(token);
    } catch {
      return NextResponse.json(
        { error: 'Unauthorized: invalid or expired session token' },
        { status: 401 }
      );
    }

    // 2. Query floors, desks, and rooms from PostgreSQL
    const floorsRes = await query(
      `SELECT id, name, level, capacity, building_name, floor_number, is_active
       FROM floors
       WHERE is_active = true
       ORDER BY level ASC;`
    );

    const desksRes = await query(
      `SELECT id, floor_id, code, zone, status, x_pos, y_pos, width, height, is_active
       FROM desks
       WHERE is_active = true
       ORDER BY code ASC;`
    );

    const roomsRes = await query(
      `SELECT id, floor_id, name, capacity, room_type, x_pos, y_pos, width, height, is_active
       FROM rooms
       WHERE is_active = true
       ORDER BY name ASC;`
    );

    return NextResponse.json({
      floors: floorsRes.rows.map((row) => ({
        id: row.id,
        name: row.name,
        level: row.level,
        capacity: row.capacity,
        building_name: row.building_name || '',
        floor_number: row.floor_number ?? row.level
      })),
      desks: desksRes.rows.map((row) => ({
        id: row.id,
        floor_id: row.floor_id,
        code: row.code,
        zone: row.zone || '',
        status: (row.status || 'AVAILABLE').toLowerCase(),
        x_pos: Number(row.x_pos || 0),
        y_pos: Number(row.y_pos || 0),
        width: Number(row.width || 40),
        height: Number(row.height || 40)
      })),
      rooms: roomsRes.rows.map((row) => ({
        id: row.id,
        floor_id: row.floor_id,
        name: row.name,
        capacity: row.capacity,
        room_type: row.room_type || 'MEETING',
        x_pos: Number(row.x_pos || 0),
        y_pos: Number(row.y_pos || 0),
        width: Number(row.width || 100),
        height: Number(row.height || 100)
      }))
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
