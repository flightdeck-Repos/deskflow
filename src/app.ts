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

  app.use('/api/v1/floors', createFloorRouter(floorService));
  app.use('/api/v1/bookings', createBookingRouter(bookingService));

  return app;
}

export const app = createApp();
export default app;
