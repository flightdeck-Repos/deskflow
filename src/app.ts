import express, { Application } from 'express';
import { createFloorRouter } from './routes/floor-router';
import { createBookingRouter } from './routes/booking-router';
import { FloorService } from './services/floor-service';
import { BookingService } from './services/booking-service';

export function createApp(
  floorService?: FloorService,
  bookingService?: BookingService
): Application {
  const app = express();
  app.use(express.json());

  // Mount API routers under both /api/v1 and /api
  const floorRouter = createFloorRouter(floorService);
  const bookingRouter = createBookingRouter(bookingService);

  app.use('/api/v1/floors', floorRouter);
  app.use('/api/floors', floorRouter);

  app.use('/api/v1/bookings', bookingRouter);
  app.use('/api/bookings', bookingRouter);

  return app;
}

export const app = createApp();
export default app;
