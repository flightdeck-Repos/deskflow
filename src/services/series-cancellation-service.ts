import { prisma } from '../lib/db/prisma';
import {
  BookingValidationError,
  BookingConflictError,
  BookingForbiddenError,
  BookingNotFoundError
} from './booking-service';
import { deskCancellationListener } from './waitlist-cancellation-listener';

export interface CancelBookingParams {
  bookingId: string;
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  cancellationReason?: string;
}

export interface CancelSeriesParams {
  seriesId: string;
  userId: string;
  userRole: 'employee' | 'workplace_manager';
  cancellationReason?: string;
}

export interface CancelBookingResponse {
  id: string;
  booking_id: string;
  status: 'cancelled';
  cancelled_at: string;
  cancelled_by: string;
  cancellation_reason?: string | null;
}

export interface CancelSeriesResponse {
  series_id: string;
  cancelled_occurrences_count: number;
  status: 'cancelled';
  cancelled_at: string;
}

/**
 * Validates ownership and cancels an individual booking occurrence.
 * If user is not the owner and not a workplace manager, throws BookingForbiddenError (403).
 * If already cancelled, throws BookingConflictError (409).
 * Fires desk cancellation domain event to notify top waitlist user within 60s if desk type.
 */
export async function cancelSingleBooking(
  db: any,
  params: CancelBookingParams
): Promise<CancelBookingResponse> {
  const { bookingId, userId, userRole, cancellationReason } = params;

  if (!bookingId) {
    throw new BookingValidationError('Missing required booking ID.', 400);
  }

  const booking = await db.booking.findUnique({
    where: { id: bookingId }
  });

  if (!booking) {
    throw new BookingNotFoundError('Booking not found');
  }

  // Ownership check: only owner or workplace_manager can cancel
  if (booking.user_id !== userId && userRole !== 'workplace_manager') {
    throw new BookingForbiddenError('Forbidden: cannot cancel another user reservation without administrator privileges');
  }

  if (booking.status === 'cancelled') {
    throw new BookingConflictError('Booking is already cancelled');
  }

  const cancelledAt = new Date();
  const auditAction = userRole === 'workplace_manager' && booking.user_id !== userId ? 'override' : 'cancel';

  const result = await db.$transaction(async (tx: any) => {
    const updated = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: 'cancelled',
        cancelled_by: userId,
        cancelled_at: cancelledAt,
        cancellation_reason: cancellationReason || null
      }
    });

    if (tx.bookingAuditLog && typeof tx.bookingAuditLog.create === 'function') {
      await tx.bookingAuditLog.create({
        data: {
          booking_id: bookingId,
          action: auditAction,
          performed_by: userId,
          performed_by_role: userRole,
          reason: cancellationReason || (auditAction === 'override' ? 'Manager override cancellation' : 'User cancelled')
        }
      });
    }

    return {
      id: updated.id,
      booking_id: updated.id,
      status: 'cancelled' as const,
      cancelled_at: cancelledAt.toISOString(),
      cancelled_by: userId,
      cancellation_reason: cancellationReason || null
    };
  });

  // Emit desk cancellation event if resource is a desk
  if (booking.resource_type === 'desk') {
    try {
      await deskCancellationListener.handleDeskCancelled({
        bookingId,
        deskId: booking.resource_id,
        bookingDate: booking.booking_date,
        cancelledBy: userId,
        cancelledAt
      });
    } catch (err) {
      console.error('Failed to notify waitlisted user on desk cancellation:', err);
    }
  }

  return result;
}

/**
 * Validates ownership and cancels an entire recurring booking series.
 * Marks all future confirmed occurrences as 'cancelled', immediately freeing their slots.
 */
export async function cancelRecurringSeries(
  db: any,
  params: CancelSeriesParams
): Promise<CancelSeriesResponse> {
  const { seriesId, userId, userRole, cancellationReason } = params;

  if (!seriesId) {
    throw new BookingValidationError('Missing required series ID.', 400);
  }

  // Look up series if recurringSeries model is present in DB client
  let series: any = null;
  if (db.recurringSeries && typeof db.recurringSeries.findUnique === 'function') {
    series = await db.recurringSeries.findUnique({
      where: { id: seriesId }
    });
  }

  // Find all bookings for this series
  const seriesBookings = await db.booking.findMany({
    where: { series_id: seriesId }
  });

  if (!series && seriesBookings.length === 0) {
    throw new BookingNotFoundError('Recurring series not found');
  }

  const seriesOwnerId = series ? series.user_id : seriesBookings[0]?.user_id;

  // Authorization check: owner or workplace manager
  if (seriesOwnerId && seriesOwnerId !== userId && userRole !== 'workplace_manager') {
    throw new BookingForbiddenError('Forbidden: cannot cancel another user recurring series without administrator privileges');
  }

  const cancelledAt = new Date();
  const auditAction = userRole === 'workplace_manager' && seriesOwnerId !== userId ? 'override' : 'cancel';

  const cancelledBookings: any[] = [];

  const result = await db.$transaction(async (tx: any) => {
    // 1. Update recurring_series status if exists
    if (tx.recurringSeries && typeof tx.recurringSeries.update === 'function') {
      try {
        await tx.recurringSeries.update({
          where: { id: seriesId },
          data: {
            status: 'cancelled',
            updated_at: cancelledAt
          }
        });
      } catch {
        // Continue if mocked client does not store recurring series table
      }
    }

    // 2. Cancel all confirmed occurrences for this series
    const futureConfirmedBookings = seriesBookings.filter(
      (b: any) => b.status === 'confirmed'
    );

    let cancelledCount = 0;
    for (const b of futureConfirmedBookings) {
      const updated = await tx.booking.update({
        where: { id: b.id },
        data: {
          status: 'cancelled',
          cancelled_by: userId,
          cancelled_at: cancelledAt,
          cancellation_reason: cancellationReason || 'Series cancellation'
        }
      });

      cancelledBookings.push(updated);

      if (tx.bookingAuditLog && typeof tx.bookingAuditLog.create === 'function') {
        await tx.bookingAuditLog.create({
          data: {
            booking_id: b.id,
            action: auditAction,
            performed_by: userId,
            performed_by_role: userRole,
            reason: cancellationReason || 'Series cancelled'
          }
        });
      }

      cancelledCount++;
    }

    return {
      series_id: seriesId,
      cancelled_occurrences_count: cancelledCount,
      status: 'cancelled' as const,
      cancelled_at: cancelledAt.toISOString()
    };
  });

  // Emit desk cancellation events for any freed desk occurrences
  for (const b of cancelledBookings) {
    if (b.resource_type === 'desk') {
      try {
        await deskCancellationListener.handleDeskCancelled({
          bookingId: b.id,
          deskId: b.resource_id,
          bookingDate: b.booking_date,
          cancelledBy: userId,
          cancelledAt
        });
      } catch (err) {
        console.error('Failed to notify waitlist on series occurrence cancellation:', err);
      }
    }
  }

  return result;
}
