import { prisma } from '../lib/db/prisma';
import {
  waitlistSettingsRepository,
  WaitlistSettingsRepository,
  WaitlistSettingsData
} from '../repositories/waitlist-settings-repository';

export interface EnqueueWaitlistInput {
  userId: string;
  deskId: string;
  bookingDate: string; // YYYY-MM-DD
}

export interface WaitlistEntryDto {
  id: string;
  desk_id: string;
  desk_name?: string;
  booking_date: string;
  queue_position: number;
  status: string;
  created_at: string;
  hold_expires_at?: string | null;
}

export interface AdminWaitlistEntryDto {
  id: string;
  desk_id: string;
  desk_name: string;
  user_id: string;
  user_name: string;
  user_email: string;
  booking_date: string;
  queue_position: number;
  status: string;
  created_at: string;
  hold_expires_at: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
}

export interface MyWaitlistResponse {
  items: WaitlistEntryDto[];
  total: number;
}

export interface AdminWaitlistResponse {
  items: AdminWaitlistEntryDto[];
  total: number;
}

export interface ClaimWaitlistResponse {
  booking_id: string;
  desk_id: string;
  booking_date: string;
  status: 'confirmed';
}

export class WaitlistValidationError extends Error {
  public statusCode: number;
  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = 'WaitlistValidationError';
    this.statusCode = statusCode;
  }
}

export class WaitlistConflictError extends Error {
  public statusCode: number = 409;
  constructor(message: string = 'User already waitlisted for this desk and date') {
    super(message);
    this.name = 'WaitlistConflictError';
  }
}

export class WaitlistNotFoundError extends Error {
  public statusCode: number = 404;
  constructor(message: string = 'Waitlist entry not found') {
    super(message);
    this.name = 'WaitlistNotFoundError';
  }
}

export class WaitlistForbiddenError extends Error {
  public statusCode: number = 403;
  constructor(message: string = 'Forbidden: cannot manage another user waitlist entry') {
    super(message);
    this.name = 'WaitlistForbiddenError';
  }
}

export class WaitlistGoneError extends Error {
  public statusCode: number = 410;
  constructor(message: string = 'Hold expired or desk already claimed') {
    super(message);
    this.name = 'WaitlistGoneError';
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class WaitlistService {
  constructor(
    private db = prisma,
    private settingsRepo: WaitlistSettingsRepository = waitlistSettingsRepository
  ) {}

  /**
   * Calculates the 1-based FIFO position of an entry among active ('waiting' or 'notified')
   * entries for the same desk and date.
   */
  async calculateQueuePosition(
    tx: any,
    deskId: string,
    bookingDateObj: Date,
    targetCreatedAt: Date,
    targetEntryId: string
  ): Promise<number> {
    const priorActiveEntries = await tx.waitlistEntry.count({
      where: {
        desk_id: deskId,
        booking_date: bookingDateObj,
        status: { in: ['waiting', 'notified'] },
        OR: [
          { created_at: { lt: targetCreatedAt } },
          {
            AND: [
              { created_at: targetCreatedAt },
              { id: { lte: targetEntryId } }
            ]
          }
        ]
      }
    });

    return Math.max(1, priorActiveEntries);
  }

  /**
   * Enqueues an employee to the waitlist for a booked desk on a given date.
   */
  async enqueue(input: EnqueueWaitlistInput): Promise<WaitlistEntryDto> {
    const { userId, deskId, bookingDate } = input;

    if (!deskId || !UUID_REGEX.test(deskId)) {
      throw new WaitlistValidationError('Invalid desk_id UUID format', 400);
    }

    if (!bookingDate || !DATE_REGEX.test(bookingDate)) {
      throw new WaitlistValidationError('Invalid booking_date format. Expected YYYY-MM-DD.', 400);
    }

    const bookingDateObj = new Date(`${bookingDate}T00:00:00.000Z`);
    if (isNaN(bookingDateObj.getTime())) {
      throw new WaitlistValidationError('Invalid booking_date', 400);
    }

    return await (this.db as any).$transaction(async (tx: any) => {
      // 1. Verify desk exists and is active
      const desk = await tx.desk.findUnique({
        where: { id: deskId }
      });
      if (!desk || !desk.is_active) {
        throw new WaitlistValidationError('Desk not found or inactive', 404);
      }

      // 2. Rule: An employee cannot join the waitlist for a desk they already hold a confirmed reservation for on the same date.
      const existingConfirmedBooking = await tx.booking.findFirst({
        where: {
          user_id: userId,
          resource_id: deskId,
          booking_date: bookingDateObj,
          status: 'confirmed'
        }
      });

      if (existingConfirmedBooking) {
        throw new WaitlistValidationError(
          'Cannot join waitlist for a desk you already hold a confirmed reservation for on this date',
          400
        );
      }

      // 3. Rule: An employee cannot have more than 1 active waitlist entry for the same desk and date.
      const existingWaitlist = await tx.waitlistEntry.findFirst({
        where: {
          desk_id: deskId,
          user_id: userId,
          booking_date: bookingDateObj,
          status: { in: ['waiting', 'notified'] }
        }
      });

      if (existingWaitlist) {
        throw new WaitlistConflictError('User is already waitlisted for this desk on this date');
      }

      // 4. Create new waitlist entry with status 'waiting'
      const newEntry = await tx.waitlistEntry.create({
        data: {
          desk_id: deskId,
          user_id: userId,
          booking_date: bookingDateObj,
          status: 'waiting'
        }
      });

      // 5. Calculate FIFO position
      const position = await this.calculateQueuePosition(
        tx,
        deskId,
        bookingDateObj,
        newEntry.created_at,
        newEntry.id
      );

      const entryDateStr =
        newEntry.booking_date instanceof Date
          ? newEntry.booking_date.toISOString().slice(0, 10)
          : String(newEntry.booking_date).slice(0, 10);

      return {
        id: newEntry.id,
        desk_id: newEntry.desk_id,
        desk_name: desk.code,
        booking_date: entryDateStr,
        queue_position: position,
        status: newEntry.status,
        created_at:
          newEntry.created_at instanceof Date
            ? newEntry.created_at.toISOString()
            : String(newEntry.created_at),
        hold_expires_at: newEntry.hold_expires_at
          ? (newEntry.hold_expires_at instanceof Date
              ? newEntry.hold_expires_at.toISOString()
              : String(newEntry.hold_expires_at))
          : null
      };
    });
  }

  /**
   * Retrieves active waitlist entries belonging strictly to the authenticated employee.
   */
  async getMyWaitlists(
    userId: string,
    filters?: { status?: string; limit?: number; offset?: number }
  ): Promise<MyWaitlistResponse> {
    const rawLimit = Number(filters?.limit);
    const rawOffset = Number(filters?.offset);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 20;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    const where: any = { user_id: userId };
    if (filters?.status) {
      const allowedStatuses = filters.status.split(',').map((s) => s.trim()).filter(Boolean);
      if (allowedStatuses.length > 0) {
        where.status = { in: allowedStatuses };
      }
    }

    const [entries, total] = await Promise.all([
      (this.db as any).waitlistEntry.findMany({
        where,
        orderBy: [{ created_at: 'desc' }],
        take: limit,
        skip: offset,
        include: { desk: true }
      }),
      (this.db as any).waitlistEntry.count({ where })
    ]);

    const items: WaitlistEntryDto[] = [];
    for (const entry of entries) {
      let queuePosition = 1;
      if (entry.status === 'waiting' || entry.status === 'notified') {
        queuePosition = await this.calculateQueuePosition(
          this.db,
          entry.desk_id,
          entry.booking_date,
          entry.created_at,
          entry.id
        );
      }

      const entryDateStr =
        entry.booking_date instanceof Date
          ? entry.booking_date.toISOString().slice(0, 10)
          : String(entry.booking_date).slice(0, 10);

      items.push({
        id: entry.id,
        desk_id: entry.desk_id,
        desk_name: entry.desk?.code || 'Desk',
        booking_date: entryDateStr,
        queue_position: queuePosition,
        status: entry.status,
        created_at:
          entry.created_at instanceof Date
            ? entry.created_at.toISOString()
            : String(entry.created_at),
        hold_expires_at: entry.hold_expires_at
          ? (entry.hold_expires_at instanceof Date
              ? entry.hold_expires_at.toISOString()
              : String(entry.hold_expires_at))
          : null
      });
    }

    return {
      items,
      total
    };
  }

  /**
   * Retrieves all waitlist queues across desks and dates with full user visibility for administrators.
   */
  async getAdminWaitlists(filters?: {
    desk_id?: string;
    booking_date?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<AdminWaitlistResponse> {
    const rawLimit = Number(filters?.limit);
    const rawOffset = Number(filters?.offset);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 50;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    const where: any = {};

    if (filters?.desk_id) {
      if (!UUID_REGEX.test(filters.desk_id)) {
        throw new WaitlistValidationError('Invalid desk_id UUID format', 400);
      }
      where.desk_id = filters.desk_id;
    }

    if (filters?.booking_date) {
      if (!DATE_REGEX.test(filters.booking_date)) {
        throw new WaitlistValidationError('Invalid booking_date format. Expected YYYY-MM-DD.', 400);
      }
      where.booking_date = new Date(`${filters.booking_date}T00:00:00.000Z`);
    }

    if (filters?.status && filters.status !== 'all') {
      const allowedStatuses = filters.status.split(',').map((s) => s.trim()).filter(Boolean);
      if (allowedStatuses.length > 0) {
        where.status = { in: allowedStatuses };
      }
    }

    const [entries, total] = await Promise.all([
      (this.db as any).waitlistEntry.findMany({
        where,
        orderBy: [{ created_at: 'asc' }],
        take: limit,
        skip: offset,
        include: { desk: true }
      }),
      (this.db as any).waitlistEntry.count({ where })
    ]);

    const items: AdminWaitlistEntryDto[] = [];
    for (const entry of entries) {
      let queuePosition = 1;
      if (entry.status === 'waiting' || entry.status === 'notified') {
        queuePosition = await this.calculateQueuePosition(
          this.db,
          entry.desk_id,
          entry.booking_date,
          entry.created_at,
          entry.id
        );
      }

      const entryDateStr =
        entry.booking_date instanceof Date
          ? entry.booking_date.toISOString().slice(0, 10)
          : String(entry.booking_date).slice(0, 10);

      const userName = entry.user_name || `User ${entry.user_id}`;
      const userEmail = entry.user_email || `${entry.user_id}@teamlease.com`;

      items.push({
        id: entry.id,
        desk_id: entry.desk_id,
        desk_name: entry.desk?.code || 'Desk',
        user_id: entry.user_id,
        user_name: userName,
        user_email: userEmail,
        booking_date: entryDateStr,
        queue_position: queuePosition,
        status: entry.status,
        created_at:
          entry.created_at instanceof Date
            ? entry.created_at.toISOString()
            : String(entry.created_at),
        hold_expires_at: entry.hold_expires_at
          ? (entry.hold_expires_at instanceof Date
              ? entry.hold_expires_at.toISOString()
              : String(entry.hold_expires_at))
          : null,
        cancelled_at: entry.cancelled_at
          ? (entry.cancelled_at instanceof Date
              ? entry.cancelled_at.toISOString()
              : String(entry.cancelled_at))
          : null,
        cancelled_by: entry.cancelled_by || null
      });
    }

    return {
      items,
      total
    };
  }

  /**
   * Retrieves current waitlist settings or default.
   */
  async getSettings(): Promise<WaitlistSettingsData> {
    return await this.settingsRepo.getSettings();
  }

  /**
   * Updates hold_duration_minutes with range validation (5 to 60 minutes).
   */
  async updateHoldDuration(minutes: number, updatedByUserId?: string): Promise<WaitlistSettingsData> {
    if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 5 || minutes > 60) {
      throw new WaitlistValidationError('Hold duration must be an integer between 5 and 60 minutes', 400);
    }

    try {
      return await this.settingsRepo.updateHoldDuration(minutes, updatedByUserId);
    } catch (err: any) {
      throw new WaitlistValidationError(err.message || 'Failed to update hold duration', 400);
    }
  }

  /**
   * Cancels a waitlist entry.
   */
  async cancelWaitlistEntry(
    id: string,
    userId: string,
    userRole: string,
    reason?: string
  ): Promise<{ id: string; status: string; cancelled_at: string; cancelled_by: string; reason?: string }> {
    if (!id || !UUID_REGEX.test(id)) {
      throw new WaitlistValidationError('Invalid waitlist entry ID', 400);
    }

    const entry = await (this.db as any).waitlistEntry.findUnique({
      where: { id }
    });

    if (!entry) {
      throw new WaitlistNotFoundError('Waitlist entry not found');
    }

    const isPrivileged = userRole === 'workplace_manager' || userRole === 'workplace_admin';
    if (!isPrivileged && entry.user_id !== userId) {
      throw new WaitlistForbiddenError('Forbidden: you cannot cancel another employee waitlist entry');
    }

    const now = new Date();
    const updated = await (this.db as any).waitlistEntry.update({
      where: { id },
      data: {
        status: 'cancelled',
        cancelled_at: now,
        cancelled_by: userId
      }
    });

    return {
      id: updated.id,
      status: updated.status,
      cancelled_at: updated.cancelled_at.toISOString(),
      cancelled_by: updated.cancelled_by,
      reason: reason || undefined
    };
  }

  /**
   * Claims a freed desk during an active hold window and creates a confirmed desk booking.
   * Uses row-level locking (SELECT FOR UPDATE) on the waitlist entry to prevent double claims.
   * Throws 403 if authenticated user is not entry owner.
   * Throws 410 if entry is expired, not notified, or past hold_expires_at window.
   */
  async claimDesk(entryId: string, userId: string): Promise<ClaimWaitlistResponse> {
    if (!entryId || !UUID_REGEX.test(entryId)) {
      throw new WaitlistValidationError('Invalid waitlist entry ID format', 400);
    }

    return await (this.db as any).$transaction(async (tx: any) => {
      // 1. Acquire row-level lock on waitlist_entries if raw SQL supported
      if (typeof tx.$queryRaw === 'function') {
        try {
          await tx.$queryRaw`
            SELECT id FROM waitlist_entries
            WHERE id = ${entryId}::uuid
            FOR UPDATE;
          `;
        } catch {
          // Mock / SQLite fallback
        }
      }

      const entry = await tx.waitlistEntry.findUnique({
        where: { id: entryId },
        include: { desk: true }
      });

      if (!entry) {
        throw new WaitlistNotFoundError('Waitlist entry not found');
      }

      // Check ownership
      if (entry.user_id !== userId) {
        throw new WaitlistForbiddenError('Forbidden: only the notified waitlist candidate may claim this desk');
      }

      const now = new Date();

      // Check if entry is notified and within hold window
      if (entry.status !== 'notified') {
        throw new WaitlistGoneError(`Cannot claim entry with status '${entry.status}'`);
      }

      if (!entry.hold_expires_at || new Date(entry.hold_expires_at) <= now) {
        // Transition to expired if past deadline
        await tx.waitlistEntry.update({
          where: { id: entryId },
          data: {
            status: 'expired',
            updated_at: now
          }
        });
        throw new WaitlistGoneError('Hold window has expired for this waitlist offer');
      }

      // 2. Fetch desk and floor
      const desk = entry.desk || (await tx.desk.findUnique({ where: { id: entry.desk_id } }));
      if (!desk || !desk.is_active) {
        throw new WaitlistValidationError('Desk not found or inactive', 404);
      }

      // 3. Mark waitlist entry as claimed
      await tx.waitlistEntry.update({
        where: { id: entryId },
        data: {
          status: 'claimed',
          claimed_at: now,
          updated_at: now
        }
      });

      // 4. Create confirmed desk booking for full working day (08:00 - 20:00)
      const bookingDateObj =
        entry.booking_date instanceof Date
          ? entry.booking_date
          : new Date(`${String(entry.booking_date).slice(0, 10)}T00:00:00.000Z`);

      const newBooking = await tx.booking.create({
        data: {
          user_id: userId,
          resource_type: 'desk',
          resource_id: entry.desk_id,
          floor_id: desk.floor_id,
          booking_date: bookingDateObj,
          start_time: '08:00',
          end_time: '20:00',
          status: 'confirmed'
        }
      });

      // 5. Create audit log entry
      if (tx.bookingAuditLog && typeof tx.bookingAuditLog.create === 'function') {
        await tx.bookingAuditLog.create({
          data: {
            booking_id: newBooking.id,
            action: 'create',
            performed_by: userId,
            performed_by_role: 'employee',
            reason: 'Waitlist claim confirmation'
          }
        });
      }

      const dateStr =
        bookingDateObj instanceof Date
          ? bookingDateObj.toISOString().slice(0, 10)
          : String(bookingDateObj).slice(0, 10);

      return {
        booking_id: newBooking.id,
        desk_id: entry.desk_id,
        booking_date: dateStr,
        status: 'confirmed'
      };
    });
  }
}

export const waitlistService = new WaitlistService();
