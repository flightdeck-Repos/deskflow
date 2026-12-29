import { prisma } from '../lib/db/prisma';

export interface WaitlistSettingsData {
  id: string;
  hold_duration_minutes: number;
  updated_at: Date;
  updated_by: string | null;
}

export class WaitlistSettingsRepository {
  constructor(private db = prisma) {}

  /**
   * Retrieves the current waitlist settings or defaults to 15 minutes.
   */
  async getSettings(): Promise<WaitlistSettingsData> {
    const setting = await (this.db as any).waitlistSettings.findFirst({
      orderBy: { updated_at: 'desc' }
    });

    if (!setting) {
      return {
        id: 'default',
        hold_duration_minutes: 15,
        updated_at: new Date(),
        updated_by: null
      };
    }

    return setting;
  }

  /**
   * Updates or sets the system-wide waitlist hold duration.
   * Throws an error if hold duration is not between 5 and 60 minutes.
   */
  async updateHoldDuration(minutes: number, updatedByUserId?: string): Promise<WaitlistSettingsData> {
    if (minutes < 5 || minutes > 60) {
      throw new Error('Hold duration must be between 5 and 60 minutes');
    }

    const existing = await (this.db as any).waitlistSettings.findFirst({
      orderBy: { updated_at: 'desc' }
    });

    if (existing) {
      return await (this.db as any).waitlistSettings.update({
        where: { id: existing.id },
        data: {
          hold_duration_minutes: minutes,
          updated_at: new Date(),
          updated_by: updatedByUserId || null
        }
      });
    }

    return await (this.db as any).waitlistSettings.create({
      data: {
        hold_duration_minutes: minutes,
        updated_by: updatedByUserId || null
      }
    });
  }
}

export const waitlistSettingsRepository = new WaitlistSettingsRepository();
