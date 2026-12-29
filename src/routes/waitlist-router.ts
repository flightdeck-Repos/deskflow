import { Router, Request, Response } from 'express';
import { authenticateToken, requireRoles } from '../lib/auth/rbac';
import {
  WaitlistService,
  waitlistService,
  WaitlistValidationError,
  WaitlistConflictError,
  WaitlistNotFoundError,
  WaitlistForbiddenError,
  WaitlistGoneError
} from '../services/waitlist-service';

export function createWaitlistRouter(service: WaitlistService = waitlistService): Router {
  const router = Router();

  // All waitlist routes require Bearer JWT authentication
  router.use(authenticateToken);

  /**
   * POST /api/v1/waitlists/:id/claim
   * Claims a freed desk during an active hold window and creates a confirmed desk booking.
   * With row-level locking (SELECT FOR UPDATE) and 410 on expiration.
   */
  router.post('/:id/claim', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const entryId = req.params.id;
      const result = await service.claimDesk(entryId, req.user.id);
      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof WaitlistValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistForbiddenError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistNotFoundError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistGoneError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * POST /api/v1/waitlists
   * Enqueues the authenticated employee to the FIFO waitlist for a desk and date.
   */
  router.post('/', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = req.body || {};
      const deskId = body.desk_id || body.deskId;
      const bookingDate = body.booking_date || body.bookingDate;

      if (!deskId || !bookingDate) {
        res.status(400).json({ error: 'Missing required parameters: desk_id and booking_date' });
        return;
      }

      const result = await service.enqueue({
        userId: req.user.id,
        deskId,
        bookingDate
      });

      res.status(201).json(result);
    } catch (err: any) {
      if (err instanceof WaitlistValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistConflictError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistNotFoundError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistForbiddenError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * GET /api/v1/waitlists/me
   * Retrieves active waitlist entries belonging strictly to the authenticated employee with anonymized position.
   */
  router.get('/me', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const offset = req.query.offset ? Number(req.query.offset) : undefined;

      const result = await service.getMyWaitlists(req.user.id, { status, limit, offset });
      res.status(200).json(result);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * DELETE /api/v1/waitlists/:id
   * Cancels a waitlist entry. Employees can cancel their own; managers/admins can cancel any.
   */
  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const entryId = req.params.id;
      const reason = req.body?.reason;

      const result = await service.cancelWaitlistEntry(
        entryId,
        req.user.id,
        req.user.role,
        reason
      );

      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof WaitlistValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistForbiddenError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistNotFoundError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  return router;
}

/**
 * Creates the administrator waitlist oversight router.
 * Guarded strictly by workplace_admin role.
 */
export function createAdminWaitlistRouter(service: WaitlistService = waitlistService): Router {
  const router = Router();

  // All admin waitlist endpoints require authentication and 'workplace_admin' role
  router.use(authenticateToken);
  router.use(requireRoles('workplace_admin'));

  /**
   * GET /api/v1/admin/waitlists
   * Lists all waitlist queues with full user identity details and timestamps.
   */
  router.get('/waitlists', async (req: Request, res: Response) => {
    try {
      const deskId = typeof req.query.desk_id === 'string' ? req.query.desk_id : undefined;
      const bookingDate = typeof req.query.booking_date === 'string' ? req.query.booking_date : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const offset = req.query.offset ? Number(req.query.offset) : undefined;

      const result = await service.getAdminWaitlists({
        desk_id: deskId,
        booking_date: bookingDate,
        status,
        limit,
        offset
      });

      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof WaitlistValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * PUT /api/v1/admin/waitlist-settings
   * Updates the system-wide waitlist hold duration window.
   */
  router.put('/waitlist-settings', async (req: Request, res: Response) => {
    try {
      const { hold_duration_minutes } = req.body || {};

      if (hold_duration_minutes === undefined || typeof hold_duration_minutes !== 'number') {
        res.status(400).json({ error: 'Missing or invalid hold_duration_minutes. Expected number between 5 and 60.' });
        return;
      }

      const updated = await service.updateHoldDuration(hold_duration_minutes, req.user?.id);

      res.status(200).json({
        hold_duration_minutes: updated.hold_duration_minutes,
        updated_at: updated.updated_at instanceof Date ? updated.updated_at.toISOString() : String(updated.updated_at),
        updated_by: updated.updated_by
      });
    } catch (err: any) {
      if (err instanceof WaitlistValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  /**
   * DELETE /api/v1/admin/waitlists/:id
   * Admin cancellation of any waitlist entry with audit reason.
   */
  router.delete('/waitlists/:id', async (req: Request, res: Response) => {
    try {
      const entryId = req.params.id;
      const reason = req.body?.reason;

      const result = await service.cancelWaitlistEntry(
        entryId,
        req.user!.id,
        req.user!.role,
        reason
      );

      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof WaitlistValidationError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistForbiddenError) {
        res.status(err.statusCode).json({ error: err.message });
      } else if (err instanceof WaitlistNotFoundError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  });

  return router;
}
