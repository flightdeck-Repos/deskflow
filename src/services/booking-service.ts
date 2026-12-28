import { prisma } from '../lib/db/prisma';

export interface CreateBookingInput {
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  resourceType: 'desk' | 'room';
  resourceId: string;
  floorId: string;
  bookingDate: string; // YYYY-MM-DD
  startTime: string;   // HH:mm
  endTime: string;     // HH:mm
}

export interface CancelBookingInput {
  bookingId: string;
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  cancellationReason?: string;
}

export interface BookingResponse {
  booking_id: string;
  resource_id: string;
  resource_type: 'desk' | 'room';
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
  constructor(message: string = 'Space already reserved for overlapping time slot') {
    super(message);
    this.name = 'BookingConflictError';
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

    // Future check: Booking cannot be in the past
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
   * Creates a new booking using transactional row-level locks and overlap detection.
   */
  async createBooking(input: CreateBookingInput): Promise<BookingResponse> {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(input.resourceId) || !uuidRegex.test(input.floorId)) {
      throw new BookingValidationError('Invalid resource_id or floor_id UUID.', 400);
    }

    if (input.resourceType !== 'desk' && input.resourceType !== 'room') {
      throw new BookingValidationError("resource_type must be either 'desk' or 'room'.", 400);
    }

    this.validateTimeAndDuration(input.bookingDate, input.startTime, input.endTime);

    const bookingDateObj = new Date(`${input.bookingDate}T00:00:00.000Z`);

    const result = await this.db.$transaction(async (tx: any) => {
      // 1. Verify resource exists, belongs to floor, and is active (with row lock if supported)
      if (input.resourceType === 'desk') {
        const desk = await tx.desk.findUnique({
          where: { id: input.resourceId }
        });
        if (!desk || desk.floor_id !== input.floorId || !desk.is_active) {
          throw new BookingValidationError('Desk not found or inactive.', 404);
        }
      } else {
        const room = await tx.meetingRoom.findUnique({
          where: { id: input.resourceId }
        });
        if (!room || room.floor_id !== input.floorId || !room.is_active) {
          throw new BookingValidationError('Meeting room not found or inactive.', 404);
        }
      }

      // 2. Lock active confirmed bookings for this resource and date to eliminate race conditions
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

      // Check for overlapping confirmed reservations:
      // Overlap condition: start_time < requested.endTime AND end_time > requested.startTime
      const overlapping = await tx.booking.findMany({
        where: {
          resource_id: input.resourceId,
          booking_date: bookingDateObj,
          status: 'confirmed',
          AND: [
            { start_time: { lt: input.endTime } },
            { end_time: { gt: input.startTime } }
          ]
        }
      });

      if (overlapping && overlapping.length > 0) {
        throw new BookingConflictError('Space already reserved for overlapping time slot');
      }

      // 3. Create the confirmed booking
      const newBooking = await tx.booking.create({
        data: {
          user_id: input.userId,
          resource_type: input.resourceType,
          resource_id: input.resourceId,
          floor_id: input.floorId,
          booking_date: bookingDateObj,
          start_time: input.startTime,
          end_time: input.endTime,
          status: 'confirmed'
        }
      });

      // 4. Log creation in audit logs
      await tx.bookingAuditLog.create({
        data: {
          booking_id: newBooking.id,
          action: 'create',
          performed_by: input.userId,
          performed_by_role: input.userRole,
          reason: 'Initial reservation'
        }
      });

      return newBooking;
    }).catch((err: any) => {
      // Handle PostgreSQL exclusion constraint violations (code 23P01)
      if (err?.code === '23P01' || /exclusion constraint|conflicting key/i.test(err?.message || '')) {
        throw new BookingConflictError();
      }
      throw err;
    });

    return {
      booking_id: result.id,
      resource_id: result.resource_id,
      resource_type: result.resource_type,
      booking_date: input.bookingDate,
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
      await tx.bookingAuditLog.create({
        data: {
          booking_id: booking.id,
          action: auditAction,
          performed_by: input.userId,
          performed_by_role: input.userRole,
          reason: input.cancellationReason || 'Cancelled by user'
        }
      });

      return {
        booking_id: updatedBooking.id,
        status: updatedBooking.status,
        cancelled_at: cancelledAt.toISOString()
      };
    });
  }
}
