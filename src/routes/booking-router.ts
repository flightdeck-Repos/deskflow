import { Router, Request, Response } from 'express';
import { authenticateToken } from '../lib/auth/rbac';
import { prisma } from '../lib/db/prisma';
import {
  BookingService,
  BookingValidationError,
  BookingConflictError,
  BookingForbiddenError,
  BookingNotFoundError
} from '../services/booking-service';
import {
  cancelSingleBooking,
  cancelRecurringSeries
} from '../services/series-cancellation-service';

export function createBookingRouter(bookingService: BookingService = new BookingService()): Router {
  const router = Router();

  // All endpoints require Bearer JWT authentication
  router.use(authenticateToken);

  /**
   * POST /api/bookings/recurring/validate
   * Evaluates recurring booking parameters and returns all generated occurrences
   * alongside conflict status for each date without persisting records.
   */
  router.post('/recurring/validate', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const {
        resource_id,
        resource_type,
        start_time_of_day,
        end_time_of_day,
        days_of_week,
        start_date,
        end_date
      } = req.body || {};

      if (!resource_id || !resource_type || !start_time_of_day || !end_time_of_day || !days_of_week || !start_date || !end_date) {
        res.status(400).json({ error: 'Missing required recurring booking parameters' });
        return;
      }

      const validation = await bookingService.validateRecurringBooking({
        resource_id,
        resource_type,
        start_time_of_day,
        end_time_of_day,
        days_of_week,
        start_date,
        end_date
      });

      res.status(200).json(validation);
    } catch (err: any) {
      if (err instanceof BookingValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof BookingConflictError) {
        res.status(409).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * POST /api/bookings/recurring
   * Creates a recurring reservation series and commits confirmed occurrence records atomically.
   */
  router.post('/recurring', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const {
        resource_id,
        resource_type,
        start_time_of_day,
        end_time_of_day,
        days_of_week,
        start_date,
        end_date,
        skip_conflicts,
        idempotency_key,
        floor_id
      } = req.body || {};

      if (!resource_id || !resource_type || !start_time_of_day || !end_time_of_day || !days_of_week || !start_date || !end_date) {
        res.status(400).json({ error: 'Missing required recurring booking parameters' });
        return;
      }

      const result = await bookingService.createRecurringSeries({
        userId: req.user.id,
        userRole: req.user.role,
        floorId: floor_id,
        resource_id,
        resource_type,
        start_time_of_day,
        end_time_of_day,
        days_of_week,
        start_date,
        end_date,
        skip_conflicts: Boolean(skip_conflicts),
        idempotency_key
      });

      res.status(201).json(result);
    } catch (err: any) {
      if (err instanceof BookingValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof BookingConflictError) {
        res.status(409).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * DELETE /api/bookings/series/:series_id
   * Cancels an entire recurring booking series and marks all future occurrences as cancelled.
   */
  router.delete('/series/:series_id', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const seriesId = req.params.series_id;
      const cancellationReason = req.body?.cancellation_reason;

      const db = (bookingService as any).db || prisma;
      const result = await cancelRecurringSeries(db, {
        seriesId,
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
      } else if (err instanceof BookingConflictError) {
        res.status(409).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * POST /api/bookings and POST /api/v1/bookings
   * Creates a new desk or room reservation with transactional advisory locks and conflict prevention.
   */
  router.post('/', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = req.body || {};
      const resource_type = body.resource_type;
      const resource_id = body.resource_id;
      const floor_id = body.floor_id;
      const booking_date = body.booking_date;
      const start_time = body.start_time;
      const end_time = body.end_time;
      const idempotency_key = body.idempotency_key;

      if (!resource_type || !resource_id || (!start_time && !body.startTime)) {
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
        startTime: start_time || body.startTime,
        endTime: end_time || body.endTime,
        start_time: start_time || body.startTime,
        end_time: end_time || body.endTime,
        idempotency_key
      });

      res.status(201).json(booking);
    } catch (err: any) {
      if (err instanceof BookingValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof BookingConflictError) {
        res.status(409).json({
          error: err.message,
          conflicting_slot: err.conflictingSlot
        });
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
   * GET /api/v1/bookings/my or /api/bookings/my-bookings
   * Lists reservations belonging to the authenticated user with limit and offset paging.
   */
  router.get('/my', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const rawLimit = Number(req.query.limit);
      const rawOffset = Number(req.query.offset);
      const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
      const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

      const bookings = await (bookingService as any).getMyBookings(req.user.id, statusFilter, { limit, offset });
      res.status(200).json(bookings);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  router.get('/my-bookings', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const rawLimit = Number(req.query.limit);
      const rawOffset = Number(req.query.offset);
      const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
      const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

      const bookings = await (bookingService as any).getMyBookings(req.user.id, statusFilter, { limit, offset });
      res.status(200).json({
        total: bookings.length,
        bookings
      });
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * GET /api/v1/bookings
   * Workplace managers only: List all bookings across floors with filtering and paging.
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
      const rawLimit = Number(req.query.limit);
      const rawOffset = Number(req.query.offset);
      const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
      const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

      const bookings = await (bookingService as any).getAllBookings({ floorId, date, status, limit, offset });
      res.status(200).json(bookings);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * DELETE /api/v1/bookings/:id and DELETE /api/bookings/:id
   * Cancels a single reservation occurrence and frees slot immediately.
   */
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const bookingId = req.params.id;
      const cancellationReason = req.body?.cancellation_reason;

      const db = (bookingService as any).db || prisma;
      let result;
      if (typeof (bookingService as any).cancelBooking === 'function') {
        result = await (bookingService as any).cancelBooking({
          bookingId,
          userId: req.user.id,
          userRole: req.user.role,
          cancellationReason
        });
      } else {
        result = await cancelSingleBooking(db, {
          bookingId,
          userId: req.user.id,
          userRole: req.user.role,
          cancellationReason
        });
      }

      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof BookingValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof BookingForbiddenError) {
        res.status(403).json({ error: err.message });
      } else if (err instanceof BookingNotFoundError) {
        res.status(404).json({ error: err.message });
      } else if (err instanceof BookingConflictError) {
        res.status(409).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  return router;
}
