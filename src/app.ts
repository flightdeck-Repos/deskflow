import express, { Application, Request, Response } from 'express';
import { createFloorRouter } from './routes/floor-router';
import { createBookingRouter } from './routes/booking-router';
import { createWaitlistRouter, createAdminWaitlistRouter } from './routes/waitlist-router';
import { createAuthRouter } from './routes/auth-router';
import { FloorService } from './services/floor-service';
import { BookingService } from './services/booking-service';
import { WaitlistService } from './services/waitlist-service';
import { query } from './lib/db/pool';
import { verifySessionToken, SESSION_COOKIE_NAME } from './lib/auth/session';

export function createApp(
  floorService?: FloorService,
  bookingService?: BookingService,
  waitlistServiceInstance?: WaitlistService
): Application {
  const app = express();
  app.use(express.json());

  // Mount Authentication Router under /api/auth and /api/v1/auth
  const authRouter = createAuthRouter();
  app.use('/api/auth', authRouter);
  app.use('/api/v1/auth', authRouter);

  // Mount Workspace API endpoint GET /api/workspace
  const workspaceHandler = async (req: Request, res: Response) => {
    try {
      // 1. Session verification
      const rawCookie = req.headers.cookie;
      let cookieToken: string | undefined;
      if (rawCookie) {
        const match = rawCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
        if (match) cookieToken = match[1];
      }

      const authHeader = req.headers['authorization'];
      let bearerToken: string | undefined;
      if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
        bearerToken = authHeader.substring(7).trim();
      }

      const token = cookieToken || bearerToken;
      if (!token) {
        return res.status(401).json({ error: 'Unauthorized: missing session token' });
      }

      try {
        verifySessionToken(token);
      } catch {
        return res.status(401).json({ error: 'Unauthorized: invalid or expired session token' });
      }

      // 2. Fetch seeded floors, desks, and rooms from PostgreSQL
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

      return res.status(200).json({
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
    } catch {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  };

  app.get('/api/workspace', workspaceHandler);
  app.get('/api/v1/workspace', workspaceHandler);

  // Mount API routers under both /api/v1 and /api
  const floorRouter = createFloorRouter(floorService);
  const bookingRouter = createBookingRouter(bookingService);
  const waitlistRouter = createWaitlistRouter(waitlistServiceInstance);
  const adminWaitlistRouter = createAdminWaitlistRouter(waitlistServiceInstance);

  app.use('/api/v1/floors', floorRouter);
  app.use('/api/floors', floorRouter);

  app.use('/api/v1/bookings', bookingRouter);
  app.use('/api/bookings', bookingRouter);

  app.use('/api/v1/waitlists', waitlistRouter);
  app.use('/api/waitlists', waitlistRouter);

  app.use('/api/v1/admin', adminWaitlistRouter);
  app.use('/api/admin', adminWaitlistRouter);

  return app;
}

export const app = createApp();
export default app;
