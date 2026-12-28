import { Router, Request, Response } from 'express';
import { authenticateToken } from '../lib/auth/rbac';
import {
  BookingService,
  BookingValidationError,
  BookingConflictError,
  BookingForbiddenError,
  BookingNotFoundError
} from '../services/booking-service';

export function createBookingRouter(bookingService: BookingService = new BookingService()): Router {
  const router = Router();

  // All endpoints require Bearer JWT authentication
  router.use(authenticateToken);

  /**
   * POST /api/v1/bookings
   * Creates a new desk or room reservation.
   */
  router.post('/', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const { resource_type, resource_id, floor_id, booking_date, start_time, end_time } = req.body || {};

      if (!resource_type || !resource_id || !floor_id || !booking_date || !start_time || !end_time) {
        res.status(400).json({ error: 'Missing required reservation parameters' });
        return;
      }

      const booking = await bookingService.createBooking({
        userId: req.user.id,
        userRole: req.user.role,
        resourceType: resource_type,
        resourceId: resource_id,
        floorId: floor_id,
        bookingDate: booking_date,
        startTime: start_time,
        endTime: end_time
      });

      res.status(201).json(booking);
    } catch (err: any) {
      if (err instanceof BookingValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof BookingConflictError) {
        res.status(409).json({ error: err.message });
      } else if (err instanceof BookingForbiddenError) {
        res.status(403).json({ error: err.message });
      } else if (err instanceof BookingNotFoundError) {
        res.status(404).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * GET /api/v1/bookings/my
   * Lists reservations belonging to the authenticated user.
   */
  router.get('/my', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const bookings = await bookingService.getMyBookings(req.user.id, statusFilter);
      res.status(200).json(bookings);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * GET /api/v1/bookings
   * Workplace managers only: List all bookings across floors with filtering.
   */
  router.get('/', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      if (req.user.role !== 'workplace_manager') {
        res.status(403).json({ error: 'Forbidden: Workplace manager role required' });
        return;
      }

      const floorId = typeof req.query.floor_id === 'string' ? req.query.floor_id : undefined;
      const date = typeof req.query.date === 'string' ? req.query.date : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;

      const bookings = await bookingService.getAllBookings({ floorId, date, status });
      res.status(200).json(bookings);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * DELETE /api/v1/bookings/:id
   * Cancels a reservation.
   */
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const bookingId = req.params.id;
      const cancellationReason = req.body?.cancellation_reason;

      const result = await bookingService.cancelBooking({
        bookingId,
        userId: req.user.id,
        userRole: req.user.role,
        cancellationReason
      });

      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof BookingValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof BookingForbiddenError) {
        res.status(403).json({ error: err.message });
      } else if (err instanceof BookingNotFoundError) {
        res.status(404).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  return router;
}
