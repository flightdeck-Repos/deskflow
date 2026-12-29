import express, { Application } from 'express';
import { createFloorRouter } from './routes/floor-router';
import { createBookingRouter } from './routes/booking-router';
import { createWaitlistRouter, createAdminWaitlistRouter } from './routes/waitlist-router';
import { FloorService } from './services/floor-service';
import { BookingService } from './services/booking-service';
import { WaitlistService } from './services/waitlist-service';

export function createApp(
  floorService?: FloorService,
  bookingService?: BookingService,
  waitlistServiceInstance?: WaitlistService
): Application {
  const app = express();
  app.use(express.json());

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
