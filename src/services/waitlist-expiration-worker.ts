import { prisma } from '../lib/db/prisma';
import {
  waitlistSettingsRepository,
  WaitlistSettingsRepository
} from '../repositories/waitlist-settings-repository';
import {
  DeskCancellationListener,
  deskCancellationListener,
  DispatchedNotification
} from './waitlist-cancellation-listener';

export interface ExpirationCascadeResult {
  expiredCount: number;
  cascadedNotifications: DispatchedNotification[];
}

export class WaitlistExpirationWorker {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private db = prisma,
    private settingsRepo: WaitlistSettingsRepository = waitlistSettingsRepository,
    private listener: DeskCancellationListener = deskCancellationListener
  ) {}

  /**
   * Scans for waitlist entries where status is 'notified' and hold_expires_at <= now.
   * For each expired entry:
   * 1. Transitions entry status to 'expired'.
   * 2. Finds the next candidate in the FIFO queue ('waiting') for that desk and date.
   * 3. Sets candidate status to 'notified' and calculates new hold_expires_at window.
   * 4. Emits availability notification.
   */
  async runCascadeCycle(now: Date = new Date()): Promise<ExpirationCascadeResult> {
    const expiredEntries = await (this.db as any).waitlistEntry.findMany({
      where: {
        status: 'notified',
        hold_expires_at: {
          lte: now
        }
      },
      orderBy: [{ hold_expires_at: 'asc' }]
    });

    if (!expiredEntries || expiredEntries.length === 0) {
      return { expiredCount: 0, cascadedNotifications: [] };
    }

    const settings = await this.settingsRepo.getSettings();
    const holdDurationMinutes = settings.hold_duration_minutes || 15;

    const cascadedNotifications: DispatchedNotification[] = [];
    let expiredCount = 0;

    for (const expired of expiredEntries) {
      await (this.db as any).$transaction(async (tx: any) => {
        // Mark current entry as expired
        await tx.waitlistEntry.update({
          where: { id: expired.id },
          data: {
            status: 'expired',
            updated_at: now
          }
        });
        expiredCount++;

        // Find the next FIFO candidate waiting for the same desk & date
        const nextCandidate = await tx.waitlistEntry.findFirst({
          where: {
            desk_id: expired.desk_id,
            booking_date: expired.booking_date,
            status: 'waiting'
          },
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }]
        });

        if (nextCandidate) {
          const holdExpiresAt = new Date(now.getTime() + holdDurationMinutes * 60 * 1000);
          const updatedCandidate = await tx.waitlistEntry.update({
            where: { id: nextCandidate.id },
            data: {
              status: 'notified',
              notified_at: now,
              hold_expires_at: holdExpiresAt,
              updated_at: now
            }
          });

          const dateStr =
            updatedCandidate.booking_date instanceof Date
              ? updatedCandidate.booking_date.toISOString().slice(0, 10)
              : String(updatedCandidate.booking_date).slice(0, 10);

          const notification: DispatchedNotification = {
            waitlistEntryId: updatedCandidate.id,
            userId: updatedCandidate.user_id,
            deskId: updatedCandidate.desk_id,
            bookingDate: dateStr,
            holdExpiresAt: updatedCandidate.hold_expires_at,
            dispatchedAt: now
          };

          cascadedNotifications.push(notification);
          this.listener.getDispatchedNotifications().push(notification);
          this.listener.emit('notification_dispatched', notification);
        }
      });
    }

    return {
      expiredCount,
      cascadedNotifications
    };
  }

  start(intervalMs: number = 60000): void {
    if (this.timer) return;
    this.timer = setInterval(async () => {
      try {
        await this.runCascadeCycle();
      } catch (err) {
        console.error('Waitlist expiration worker error:', err);
      }
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export const waitlistExpirationWorker = new WaitlistExpirationWorker();
