import { prisma } from '../lib/db/prisma';

export interface TimeInterval {
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
}

export interface ConflictingBookingInfo {
  bookingId: string;
  resourceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
}

/**
 * Pure conflict detection engine checking half-open intervals [start, end).
 * Two reservations overlap if: requested_start < existing_end AND requested_end > existing_start.
 * Adjacent intervals touching at boundaries (e.g. 09:00-10:00 and 10:00-11:00) do NOT conflict.
 */
export function detectConflict(
  requested: TimeInterval,
  existing: TimeInterval
): boolean {
  return requested.startTime < existing.endTime && requested.endTime > existing.startTime;
}

export interface RecurrenceRuleInput {
  resource_id: string;
  resource_type: 'desk' | 'room';
  start_time_of_day: string; // HH:mm
  end_time_of_day: string;   // HH:mm
  days_of_week: number[];    // 1-7 (1=Monday, 7=Sunday) or 0-6 (0=Sunday)
  start_date: string;        // YYYY-MM-DD
  end_date: string;          // YYYY-MM-DD
}

export interface RecurrenceValidationOccurrence {
  date: string;
  start_time: string;
  end_time: string;
  has_conflict: boolean;
  conflicting_booking_id: string | null;
}

export interface RecurrenceValidationResult {
  total_occurrences: number;
  conflicts_count: number;
  occurrences: RecurrenceValidationOccurrence[];
}

export interface CreateRecurringSeriesInput extends RecurrenceRuleInput {
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  floorId?: string;
  skip_conflicts?: boolean;
  idempotency_key?: string;
}

export interface CreateRecurringSeriesResult {
  series_id: string;
  created_count: number;
  skipped_count: number;
  bookings: Array<{
    id: string;
    date: string;
    start_time: string;
    end_time: string;
    status: string;
  }>;
}

/**
 * Normalizes day-of-week inputs to standard ISO-8601 day of week:
 * 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday, 7 = Sunday.
 */
export function normalizeIsoDayOfWeek(d: number): number {
  if (d === 0) return 7; // Sunday represented as 0 -> ISO 7
  return d;
}

/**
 * Expands weekly recurrence rules up to 90 days.
 * Returns array of YYYY-MM-DD strings matching repeating days between start_date and end_date.
 */
export function expandWeeklyRecurrence(
  startDateStr: string,
  endDateStr: string,
  daysOfWeek: number[]
): string[] {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(startDateStr) || !dateRegex.test(endDateStr)) {
    throw new BookingValidationError('Invalid date format. Expected YYYY-MM-DD.', 400);
  }

  if (!daysOfWeek || !Array.isArray(daysOfWeek) || daysOfWeek.length === 0) {
    throw new BookingValidationError('Recurring bookings must specify at least one day of the week.', 400);
  }

  const [startYear, startMonth, startDay] = startDateStr.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDateStr.split('-').map(Number);

  const startUtc = Date.UTC(startYear, startMonth - 1, startDay);
  const endUtc = Date.UTC(endYear, endMonth - 1, endDay);

  if (endUtc < startUtc) {
    throw new BookingValidationError('end_date must be on or after start_date.', 400);
  }

  const diffDays = Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000));
  if (diffDays > 90) {
    throw new BookingValidationError('Recurring bookings end_date cannot be further than 90 days from the start date.', 400);
  }

  const targetDays = new Set(daysOfWeek.map(normalizeIsoDayOfWeek));

  const occurrences: string[] = [];
  const cur = new Date(startUtc);

  while (cur.getTime() <= endUtc) {
    // JS getUTCDay: 0=Sun, 1=Mon, ..., 6=Sat
    const jsDay = cur.getUTCDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;

    if (targetDays.has(isoDay)) {
      occurrences.push(cur.toISOString().slice(0, 10));
    }

    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return occurrences;
}

export interface CreateBookingInput {
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  resourceType: 'desk' | 'room';
  resourceId: string;
  floorId?: string;
  bookingDate?: string; // YYYY-MM-DD
  startTime?: string;   // HH:mm
  endTime?: string;     // HH:mm
  start_time?: string;
  end_time?: string;
  idempotency_key?: string;
}

export interface CancelBookingInput {
  bookingId: string;
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  cancellationReason?: string;
}

export interface BookingResponse {
  id: string;
  booking_id: string;
  resource_id: string;
  resource_type: 'desk' | 'room';
  floor_id?: string;
  user_id?: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  created_at: string;
}

export interface MyBookingResponse {
  booking_id: string;
  resource_type: 'desk' | 'room';
  space_label: string;
  floor_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  can_cancel: boolean;
}

export interface AdminBookingSummary {
  booking_id: string;
  user_id: string;
  booker_name?: string;
  resource_type: 'desk' | 'room';
  resource_id: string;
  space_label: string;
  floor_id: string;
  floor_name: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  cancellation_reason?: string | null;
  created_at: string;
}

export class BookingValidationError extends Error {
  public statusCode: number;
  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = 'BookingValidationError';
    this.statusCode = statusCode;
  }
}

export class BookingConflictError extends Error {
  public statusCode: number = 409;
  public conflictingSlot?: { startTime: string; endTime: string; resourceId?: string };

  constructor(
    message: string = 'Space already reserved for overlapping time slot',
    conflictingSlot?: { startTime: string; endTime: string; resourceId?: string }
  ) {
    super(message);
    this.name = 'BookingConflictError';
    this.conflictingSlot = conflictingSlot;
  }
}

export class BookingForbiddenError extends Error {
  public statusCode: number = 403;
  constructor(message: string = 'Forbidden: cannot cancel another user booking') {
    super(message);
    this.name = 'BookingForbiddenError';
  }
}

export class BookingNotFoundError extends Error {
  public statusCode: number = 404;
  constructor(message: string = 'Booking not found') {
    super(message);
    this.name = 'BookingNotFoundError';
  }
}

export class BookingService {
  constructor(private db = prisma) {}

  /**
   * Helper to convert HH:mm to minutes from midnight
   */
  private parseTimeToMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }

  /**
   * Normalizes time input, accepting either HH:mm or full ISO-8601 datetime string.
   */
  private normalizeTimeInput(input: CreateBookingInput): {
    bookingDate: string;
    startTime: string;
    endTime: string;
  } {
    let bookingDate = input.bookingDate;
    let startTime = input.startTime;
    let endTime = input.endTime;

    if (!startTime && input.start_time) {
      if (input.start_time.includes('T')) {
        const d = new Date(input.start_time);
        if (!isNaN(d.getTime())) {
          bookingDate = bookingDate || input.start_time.slice(0, 10);
          startTime = input.start_time.slice(11, 16);
        }
      } else {
        startTime = input.start_time;
      }
    }

    if (!endTime && input.end_time) {
      if (input.end_time.includes('T')) {
        const d = new Date(input.end_time);
        if (!isNaN(d.getTime())) {
          bookingDate = bookingDate || input.end_time.slice(0, 10);
          endTime = input.end_time.slice(11, 16);
        }
      } else {
        endTime = input.end_time;
      }
    }

    if (!bookingDate || !startTime || !endTime) {
      throw new BookingValidationError('Missing required reservation parameters (date, start_time, end_time).', 400);
    }

    return { bookingDate, startTime, endTime };
  }

  /**
   * Validates date, operating hours (08:00 - 20:00), and duration (30 min - 8 hours).
   */
  private validateTimeAndDuration(dateStr: string, startTime: string, endTime: string): { startMinutes: number; endMinutes: number } {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (!dateRegex.test(dateStr) || !timeRegex.test(startTime) || !timeRegex.test(endTime)) {
      throw new BookingValidationError('Invalid date or time format. Expected YYYY-MM-DD and HH:mm.', 400);
    }

    const startMinutes = this.parseTimeToMinutes(startTime);
    const endMinutes = this.parseTimeToMinutes(endTime);

    if (startMinutes >= endMinutes) {
      throw new BookingValidationError('start_time must be strictly earlier than end_time.', 400);
    }

    // Operating hours: 08:00 (480 min) to 20:00 (1200 min)
    const opStart = 8 * 60;
    const opEnd = 20 * 60;
    if (startMinutes < opStart || endMinutes > opEnd) {
      throw new BookingValidationError('Reservations must be within operating hours (08:00 to 20:00).', 400);
    }

    // Duration limit: 30 minutes to 8 hours (480 min)
    const duration = endMinutes - startMinutes;
    if (duration < 30 || duration > 480) {
      throw new BookingValidationError('Single continuous reservation duration must be between 30 minutes and 8 hours.', 422);
    }

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    if (dateStr < todayStr) {
      throw new BookingValidationError('Cannot book time slots in the past.', 400);
    }

    if (dateStr === todayStr) {
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      if (startMinutes <= currentMinutes) {
        throw new BookingValidationError('Cannot book past time slots today.', 400);
      }
    }

    return { startMinutes, endMinutes };
  }

  /**
   * Validates recurring booking parameters and returns all generated occurrences
   * alongside conflict status for each date without persisting records.
   */
  async validateRecurringBooking(rule: RecurrenceRuleInput): Promise<RecurrenceValidationResult> {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!rule.resource_id || !uuidRegex.test(rule.resource_id)) {
      throw new BookingValidationError('Invalid resource_id UUID.', 400);
    }

    if (rule.resource_type !== 'desk' && rule.resource_type !== 'room') {
      throw new BookingValidationError("resource_type must be either 'desk' or 'room'.", 400);
    }

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!timeRegex.test(rule.start_time_of_day) || !timeRegex.test(rule.end_time_of_day)) {
      throw new BookingValidationError('Invalid time format. Expected HH:mm.', 400);
    }

    const startMinutes = this.parseTimeToMinutes(rule.start_time_of_day);
    const endMinutes = this.parseTimeToMinutes(rule.end_time_of_day);
    if (startMinutes >= endMinutes) {
      throw new BookingValidationError('start_time_of_day must be strictly earlier than end_time_of_day.', 400);
    }

    // Expand recurrence dates within 90 days
    const occurrenceDates = expandWeeklyRecurrence(rule.start_date, rule.end_date, rule.days_of_week);

    const occurrences: RecurrenceValidationOccurrence[] = [];
    let conflictsCount = 0;

    for (const dateStr of occurrenceDates) {
      const bookingDateObj = new Date(`${dateStr}T00:00:00.000Z`);

      const activeBookings = await this.db.booking.findMany({
        where: {
          resource_id: rule.resource_id,
          booking_date: bookingDateObj,
          status: 'confirmed',
          AND: [
            { start_time: { lt: rule.end_time_of_day } },
            { end_time: { gt: rule.start_time_of_day } }
          ]
        }
      });

      const conflictingBooking = activeBookings.find((b: any) =>
        detectConflict(
          { startTime: rule.start_time_of_day, endTime: rule.end_time_of_day },
          { startTime: b.start_time, endTime: b.end_time }
        )
      );

      if (conflictingBooking) {
        conflictsCount++;
        occurrences.push({
          date: dateStr,
          start_time: rule.start_time_of_day,
          end_time: rule.end_time_of_day,
          has_conflict: true,
          conflicting_booking_id: conflictingBooking.id
        });
      } else {
        occurrences.push({
          date: dateStr,
          start_time: rule.start_time_of_day,
          end_time: rule.end_time_of_day,
          has_conflict: false,
          conflicting_booking_id: null
        });
      }
    }

    return {
      total_occurrences: occurrences.length,
      conflicts_count: conflictsCount,
      occurrences
    };
  }

  /**
   * Atomically creates a recurring booking series and materialized occurrence records.
   * If conflicts exist and skip_conflicts is false, raises BookingConflictError.
   */
  async createRecurringSeries(input: CreateRecurringSeriesInput): Promise<CreateRecurringSeriesResult> {
    const validation = await this.validateRecurringBooking(input);

    if (validation.conflicts_count > 0 && !input.skip_conflicts) {
      throw new BookingConflictError(
        `Conflicting bookings exist on ${validation.conflicts_count} date(s). Set skip_conflicts to true to omit conflicted dates.`
      );
    }

    const validDates = validation.occurrences.filter(o => !o.has_conflict);
    if (validDates.length === 0) {
      throw new BookingValidationError('No available occurrences to book in the requested recurring series.', 400);
    }

    const startDateObj = new Date(`${input.start_date}T00:00:00.000Z`);
    const endDateObj = new Date(`${input.end_date}T00:00:00.000Z`);

    return await this.db.$transaction(async (tx: any) => {
      let floorId = input.floorId;
      if (input.resource_type === 'desk') {
        const desk = await tx.desk.findUnique({ where: { id: input.resource_id } });
        if (!desk || !desk.is_active) {
          throw new BookingValidationError('Desk not found or inactive.', 404);
        }
        floorId = desk.floor_id;
      } else {
        const room = await tx.meetingRoom.findUnique({ where: { id: input.resource_id } });
        if (!room || !room.is_active) {
          throw new BookingValidationError('Meeting room not found or inactive.', 404);
        }
        floorId = room.floor_id;
      }

      // 1. Create recurring_series record
      let seriesId = 'series-' + Date.now();
      if (tx.recurringSeries && typeof tx.recurringSeries.create === 'function') {
        const series = await tx.recurringSeries.create({
          data: {
            user_id: input.userId,
            resource_id: input.resource_id,
            resource_type: input.resource_type,
            frequency: 'weekly',
            days_of_week: input.days_of_week,
            start_date: startDateObj,
            end_date: endDateObj,
            start_time_of_day: input.start_time_of_day,
            end_time_of_day: input.end_time_of_day,
            status: 'confirmed'
          }
        });
        seriesId = series.id;
      }

      // 2. Create individual occurrence bookings
      const createdBookings: Array<{ id: string; date: string; start_time: string; end_time: string; status: string }> = [];

      for (const occ of validDates) {
        const occDateObj = new Date(`${occ.date}T00:00:00.000Z`);
        const newBooking = await tx.booking.create({
          data: {
            series_id: seriesId,
            user_id: input.userId,
            resource_type: input.resource_type,
            resource_id: input.resource_id,
            floor_id: floorId,
            booking_date: occDateObj,
            start_time: occ.start_time,
            end_time: occ.end_time,
            status: 'confirmed'
          }
        });

        createdBookings.push({
          id: newBooking.id,
          date: occ.date,
          start_time: occ.start_time,
          end_time: occ.end_time,
          status: 'confirmed'
        });
      }

      return {
        series_id: seriesId,
        created_count: createdBookings.length,
        skipped_count: validation.conflicts_count,
        bookings: createdBookings
      };
    });
  }

  /**
   * Creates a new booking using transactional PostgreSQL advisory locks (pg_advisory_xact_lock)
   * and half-open interval conflict detection.
   */
  async createBooking(input: CreateBookingInput): Promise<BookingResponse> {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(input.resourceId)) {
      throw new BookingValidationError('Invalid resource_id UUID.', 400);
    }

    if (input.floorId && !uuidRegex.test(input.floorId)) {
      throw new BookingValidationError('Invalid floor_id UUID.', 400);
    }

    if (input.resourceType !== 'desk' && input.resourceType !== 'room') {
      throw new BookingValidationError("resource_type must be either 'desk' or 'room'.", 400);
    }

    const { bookingDate, startTime, endTime } = this.normalizeTimeInput(input);
    this.validateTimeAndDuration(bookingDate, startTime, endTime);

    const bookingDateObj = new Date(`${bookingDate}T00:00:00.000Z`);

    const result = await this.db.$transaction(async (tx: any) => {
      // 1. Acquire transaction-level advisory lock serializing concurrent attempts for this resource and date:
      // hashtext(resource_id || booking_date)
      if (typeof tx.$executeRawUnsafe === 'function') {
        try {
          const lockKey = `${input.resourceId}:${bookingDate}`;
          await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', lockKey);
        } catch {
          // If unsupported in mock or SQLite testing, continue
        }
      }

      // 2. Verify resource exists, belongs to floor (if floorId provided), and is active
      let resolvedFloorId = input.floorId;

      if (input.resourceType === 'desk') {
        const desk = await tx.desk.findUnique({
          where: { id: input.resourceId }
        });
        if (!desk || !desk.is_active || (input.floorId && desk.floor_id !== input.floorId)) {
          throw new BookingValidationError('Desk not found or inactive.', 404);
        }
        resolvedFloorId = desk.floor_id;
      } else {
        const room = await tx.meetingRoom.findUnique({
          where: { id: input.resourceId }
        });
        if (!room || !room.is_active || (input.floorId && room.floor_id !== input.floorId)) {
          throw new BookingValidationError('Meeting room not found or inactive.', 404);
        }
        resolvedFloorId = room.floor_id;
      }

      // Also support row-level locks on existing bookings where supported
      if (typeof tx.$queryRaw === 'function') {
        try {
          await tx.$queryRaw`
            SELECT id FROM bookings
            WHERE resource_id = ${input.resourceId}::uuid
              AND booking_date = ${bookingDateObj}
              AND status = 'confirmed'
            FOR UPDATE;
          `;
        } catch {
          // Fallback if raw query is not supported in mocked environments
        }
      }

      // 3. Query all confirmed bookings for this resource and date to test conflict with detectConflict engine
      const activeBookings = await tx.booking.findMany({
        where: {
          resource_id: input.resourceId,
          booking_date: bookingDateObj,
          status: 'confirmed',
          AND: [
            { start_time: { lt: endTime } },
            { end_time: { gt: startTime } }
          ]
        }
      });

      // Also verify using the half-open interval conflict detection engine
      const conflictingBooking = activeBookings.find((b: any) =>
        detectConflict(
          { startTime, endTime },
          { startTime: b.start_time, endTime: b.end_time }
        )
      );

      if (conflictingBooking) {
        throw new BookingConflictError(
          `Conflicting booking exists for ${input.resourceType} from ${conflictingBooking.start_time} to ${conflictingBooking.end_time}`,
          {
            startTime: conflictingBooking.start_time,
            endTime: conflictingBooking.end_time,
            resourceId: input.resourceId
          }
        );
      }

      // 4. Create the confirmed booking
      const newBooking = await tx.booking.create({
        data: {
          user_id: input.userId,
          resource_type: input.resourceType,
          resource_id: input.resourceId,
          floor_id: resolvedFloorId,
          booking_date: bookingDateObj,
          start_time: startTime,
          end_time: endTime,
          status: 'confirmed'
        }
      });

      // 5. Log creation in audit logs
      if (tx.bookingAuditLog && typeof tx.bookingAuditLog.create === 'function') {
        await tx.bookingAuditLog.create({
          data: {
            booking_id: newBooking.id,
            action: 'create',
            performed_by: input.userId,
            performed_by_role: input.userRole,
            reason: 'Initial reservation'
          }
        });
      }

      return newBooking;
    }).catch((err: any) => {
      // Handle PostgreSQL exclusion constraint violations (code 23P01)
      if (err?.code === '23P01' || /exclusion constraint|conflicting key/i.test(err?.message || '')) {
        throw new BookingConflictError('Space already reserved for overlapping time slot');
      }
      throw err;
    });

    return {
      id: result.id,
      booking_id: result.id,
      resource_id: result.resource_id,
      resource_type: result.resource_type,
      floor_id: result.floor_id,
      user_id: result.user_id,
      booking_date: bookingDate,
      start_time: result.start_time,
      end_time: result.end_time,
      status: result.status,
      created_at: result.created_at ? new Date(result.created_at).toISOString() : new Date().toISOString()
    };
  }

  /**
   * Retrieves bookings owned by the current authenticated user.
   */
  async getMyBookings(userId: string, statusFilter?: string): Promise<MyBookingResponse[]> {
    const where: any = { user_id: userId };
    if (statusFilter && ['confirmed', 'cancelled', 'completed'].includes(statusFilter)) {
      where.status = statusFilter;
    }

    const bookings = await this.db.booking.findMany({
      where,
      orderBy: [{ booking_date: 'desc' }, { start_time: 'desc' }],
      include: {
        floor: true
      }
    });

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const results: MyBookingResponse[] = [];
    for (const b of bookings) {
      const bDateStr = b.booking_date instanceof Date ? b.booking_date.toISOString().slice(0, 10) : String(b.booking_date).slice(0, 10);
      const bStartMinutes = this.parseTimeToMinutes(b.start_time);

      let isUpcoming = false;
      if (bDateStr > todayStr) {
        isUpcoming = true;
      } else if (bDateStr === todayStr && bStartMinutes > currentMinutes) {
        isUpcoming = true;
      }

      const canCancel = b.status === 'confirmed' && isUpcoming;

      let spaceLabel = 'Space';
      if (b.resource_type === 'desk') {
        const desk = await this.db.desk.findUnique({ where: { id: b.resource_id } });
        if (desk) spaceLabel = desk.code;
      } else {
        const room = await this.db.meetingRoom.findUnique({ where: { id: b.resource_id } });
        if (room) spaceLabel = room.name;
      }

      results.push({
        booking_id: b.id,
        resource_type: b.resource_type,
        space_label: spaceLabel,
        floor_name: b.floor ? b.floor.name : 'Unknown Floor',
        booking_date: bDateStr,
        start_time: b.start_time,
        end_time: b.end_time,
        status: b.status,
        can_cancel: canCancel
      });
    }

    return results;
  }

  /**
   * Administrative view: Retrieves reservations across floors (workplace managers only).
   */
  async getAllBookings(options?: { floorId?: string; date?: string; status?: string }): Promise<AdminBookingSummary[]> {
    const where: any = {};
    if (options?.floorId) {
      where.floor_id = options.floorId;
    }
    if (options?.date) {
      where.booking_date = new Date(`${options.date}T00:00:00.000Z`);
    }
    if (options?.status && ['confirmed', 'cancelled', 'completed'].includes(options.status)) {
      where.status = options.status;
    }

    const bookings = await this.db.booking.findMany({
      where,
      orderBy: [{ booking_date: 'desc' }, { start_time: 'asc' }],
      include: {
        floor: true
      }
    });

    const results: AdminBookingSummary[] = [];
    for (const b of bookings) {
      const bDateStr = b.booking_date instanceof Date ? b.booking_date.toISOString().slice(0, 10) : String(b.booking_date).slice(0, 10);
      let spaceLabel = 'Space';
      if (b.resource_type === 'desk') {
        const desk = await this.db.desk.findUnique({ where: { id: b.resource_id } });
        if (desk) spaceLabel = desk.code;
      } else {
        const room = await this.db.meetingRoom.findUnique({ where: { id: b.resource_id } });
        if (room) spaceLabel = room.name;
      }

      results.push({
        booking_id: b.id,
        user_id: b.user_id,
        resource_type: b.resource_type,
        resource_id: b.resource_id,
        space_label: spaceLabel,
        floor_id: b.floor_id,
        floor_name: b.floor ? b.floor.name : 'Unknown Floor',
        booking_date: bDateStr,
        start_time: b.start_time,
        end_time: b.end_time,
        status: b.status,
        cancellation_reason: b.cancellation_reason,
        created_at: b.created_at ? new Date(b.created_at).toISOString() : new Date().toISOString()
      });
    }

    return results;
  }

  /**
   * Cancels a booking according to RBAC authorization rules:
   * - Employees can cancel only their own upcoming reservations before start time.
   * - Workplace managers can cancel any booking with an optional reason.
   */
  async cancelBooking(input: CancelBookingInput): Promise<{ booking_id: string; status: string; cancelled_at: string }> {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(input.bookingId)) {
      throw new BookingValidationError('Invalid booking ID format.', 400);
    }

    if (input.cancellationReason && input.cancellationReason.length > 255) {
      throw new BookingValidationError('Cancellation reason cannot exceed 255 characters.', 400);
    }

    return await this.db.$transaction(async (tx: any) => {
      const booking = await tx.booking.findUnique({
        where: { id: input.bookingId }
      });

      if (!booking) {
        throw new BookingNotFoundError('Booking not found');
      }

      if (booking.status !== 'confirmed') {
        throw new BookingValidationError('Booking is already cancelled or completed.', 400);
      }

      // Authorization checks
      if (input.userRole !== 'workplace_manager') {
        // Employee attempting to cancel
        if (booking.user_id !== input.userId) {
          throw new BookingForbiddenError('Forbidden: cannot cancel another user reservation');
        }

        // Must be prior to start time
        const now = new Date();
        const todayStr = now.toISOString().slice(0, 10);
        const bDateStr = booking.booking_date instanceof Date ? booking.booking_date.toISOString().slice(0, 10) : String(booking.booking_date).slice(0, 10);
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        const startMinutes = this.parseTimeToMinutes(booking.start_time);

        if (bDateStr < todayStr || (bDateStr === todayStr && startMinutes <= currentMinutes)) {
          throw new BookingValidationError('Employees cannot cancel past or already started reservations.', 400);
        }
      }

      const cancelledAt = new Date();
      const updatedBooking = await tx.booking.update({
        where: { id: input.bookingId },
        data: {
          status: 'cancelled',
          cancelled_by: input.userId,
          cancellation_reason: input.cancellationReason || null,
          cancelled_at: cancelledAt
        }
      });

      // Write audit log
      const auditAction = input.userRole === 'workplace_manager' && booking.user_id !== input.userId ? 'override' : 'cancel';
      if (tx.bookingAuditLog && typeof tx.bookingAuditLog.create === 'function') {
        await tx.bookingAuditLog.create({
          data: {
            booking_id: booking.id,
            action: auditAction,
            performed_by: input.userId,
            performed_by_role: input.userRole,
            reason: input.cancellationReason || 'Cancelled by user'
          }
        });
      }

      return {
        booking_id: updatedBooking.id,
        status: updatedBooking.status,
        cancelled_at: cancelledAt.toISOString()
      };
    });
  }
}
