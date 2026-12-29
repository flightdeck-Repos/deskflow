import { EventEmitter } from 'events';
import { prisma } from '../lib/db/prisma';
import {
  waitlistSettingsRepository,
  WaitlistSettingsRepository
} from '../repositories/waitlist-settings-repository';

export interface DeskCancellationEvent {
  bookingId: string;
  deskId: string;
  bookingDate: string | Date;
  cancelledBy: string;
  cancelledAt: Date;
}

export interface DispatchedNotification {
  waitlistEntryId: string;
  userId: string;
  deskId: string;
  bookingDate: string;
  holdExpiresAt: Date;
  dispatchedAt: Date;
}

export class DeskCancellationListener extends EventEmitter {
  private dispatchedNotifications: DispatchedNotification[] = [];

  constructor(
    private db = prisma,
    private settingsRepo: WaitlistSettingsRepository = waitlistSettingsRepository
  ) {
    super();
  }

  public getDispatchedNotifications(): DispatchedNotification[] {
    return this.dispatchedNotifications;
  }

  public clearDispatchedNotifications(): void {
    this.dispatchedNotifications = [];
  }

  /**
   * Processes a desk cancellation event:
   * 1. Finds the top waitlisted user ('waiting') in FIFO order (created_at asc).
   * 2. Sets entry status to 'notified', hold_expires_at based on settings.
   * 3. Dispatches availability notification.
   */
  async handleDeskCancelled(event: DeskCancellationEvent): Promise<DispatchedNotification | null> {
    const { deskId, bookingDate } = event;

    const bookingDateObj =
      bookingDate instanceof Date
        ? bookingDate
        : new Date(`${typeof bookingDate === 'string' && bookingDate.includes('T') ? bookingDate : `${bookingDate}T00:00:00.000Z`}`);

    const settings = await this.settingsRepo.getSettings();
    const holdDurationMinutes = settings.hold_duration_minutes || 15;

    return await (this.db as any).$transaction(async (tx: any) => {
      // Find the top waiting user strictly ordered by created_at ascending (FIFO)
      const topWaitingEntry = await tx.waitlistEntry.findFirst({
        where: {
          desk_id: deskId,
          booking_date: bookingDateObj,
          status: 'waiting'
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }]
      });

      if (!topWaitingEntry) {
        return null;
      }

      const now = new Date();
      const holdExpiresAt = new Date(now.getTime() + holdDurationMinutes * 60 * 1000);

      const updated = await tx.waitlistEntry.update({
        where: { id: topWaitingEntry.id },
        data: {
          status: 'notified',
          notified_at: now,
          hold_expires_at: holdExpiresAt,
          updated_at: now
        }
      });

      const dateStr =
        updated.booking_date instanceof Date
          ? updated.booking_date.toISOString().slice(0, 10)
          : String(updated.booking_date).slice(0, 10);

      const notification: DispatchedNotification = {
        waitlistEntryId: updated.id,
        userId: updated.user_id,
        deskId: updated.desk_id,
        bookingDate: dateStr,
        holdExpiresAt: updated.hold_expires_at,
        dispatchedAt: now
      };

      this.dispatchedNotifications.push(notification);
      this.emit('notification_dispatched', notification);

      return notification;
    });
  }
}

export const deskCancellationListener = new DeskCancellationListener();
