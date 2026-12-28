import { Router, Request, Response } from 'express';
import { authenticateToken } from '../lib/auth/rbac';
import { FloorService } from '../services/floor-service';

export function createFloorRouter(floorService: FloorService = new FloorService()): Router {
  const router = Router();

  // All endpoints require Bearer JWT authentication
  router.use(authenticateToken);

  /**
   * GET /api/v1/floors
   */
  router.get('/', async (_req: Request, res: Response) => {
    try {
      const floors = await floorService.getActiveFloors();
      res.status(200).json(floors);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * GET /api/v1/floors/:id/layout
   */
  router.get('/:id/layout', async (req: Request, res: Response) => {
    const floorId = req.params.id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(floorId)) {
      res.status(400).json({ error: 'Invalid floor ID format' });
      return;
    }

    try {
      const layout = await floorService.getFloorLayout(floorId);
      if (!layout) {
        res.status(404).json({ error: 'Floor not found' });
        return;
      }
      res.status(200).json(layout);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  /**
   * GET /api/v1/floors/:id/availability
   */
  router.get('/:id/availability', async (req: Request, res: Response) => {
    const floorId = req.params.id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(floorId)) {
      res.status(400).json({ error: 'Invalid floor ID format' });
      return;
    }

    const { date, start_time, end_time } = req.query;

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (
      typeof date !== 'string' ||
      !dateRegex.test(date) ||
      typeof start_time !== 'string' ||
      !timeRegex.test(start_time) ||
      typeof end_time !== 'string' ||
      !timeRegex.test(end_time)
    ) {
      res.status(400).json({ error: 'Missing or invalid date/time format (expected YYYY-MM-DD and HH:mm)' });
      return;
    }

    if (start_time >= end_time) {
      res.status(400).json({ error: 'start_time must be earlier than end_time' });
      return;
    }

    try {
      const availability = await floorService.getFloorAvailability(
        floorId,
        date,
        start_time,
        end_time
      );

      if (!availability) {
        res.status(404).json({ error: 'Floor not found' });
        return;
      }

      res.status(200).json(availability);
    } catch {
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  return router;
}
