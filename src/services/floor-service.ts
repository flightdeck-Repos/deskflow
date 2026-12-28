import { prisma } from '../lib/db/prisma';

export interface FloorSummary {
  id: string;
  name: string;
  floor_number: number;
  building_name: string;
  desk_count: number;
  room_count: number;
}

export interface FloorLayoutResponse {
  floor_id: string;
  dimensions: {
    width: number;
    height: number;
  };
  desks: Array<{
    id: string;
    code: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  rooms: Array<{
    id: string;
    name: string;
    capacity: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
}

export interface SpaceAvailability {
  resource_id: string;
  resource_type: 'desk' | 'room';
  status: 'available' | 'booked';
  booker_display_name: string | null;
}

export interface FloorAvailabilityResponse {
  floor_id: string;
  date: string;
  start_time: string;
  end_time: string;
  spaces: SpaceAvailability[];
}

// User directory provider to resolve colleague display names while keeping PII hidden
export interface UserDirectory {
  getUserPublicName(userId: string): Promise<string>;
}

export const defaultUserDirectory: UserDirectory = {
  async getUserPublicName(userId: string): Promise<string> {
    const knownUsers: Record<string, string> = {
      'user_colleague_1': 'Colleague A',
      'user_colleague_2': 'Colleague B',
      'user_123': 'Colleague'
    };
    return knownUsers[userId] || 'Colleague';
  }
};

export class FloorService {
  constructor(
    private db = prisma,
    private userDirectory: UserDirectory = defaultUserDirectory
  ) {}

  /**
   * Retrieves active office floors with desk and meeting room counts.
   */
  async getActiveFloors(): Promise<FloorSummary[]> {
    const floors = await this.db.floor.findMany({
      where: { is_active: true },
      orderBy: [{ building_name: 'asc' }, { floor_number: 'asc' }],
      include: {
        _count: {
          select: {
            desks: { where: { is_active: true } },
            meeting_rooms: { where: { is_active: true } }
          }
        }
      }
    });

    return floors.map((f: { id: string; name: string; floor_number: number; building_name: string; _count: { desks: number; meeting_rooms: number } }) => ({
      id: f.id,
      name: f.name,
      floor_number: f.floor_number,
      building_name: f.building_name,
      desk_count: f._count.desks,
      room_count: f._count.meeting_rooms
    }));
  }

  /**
   * Retrieves floor vector layout coordinates and boundaries.
   */
  async getFloorLayout(floorId: string): Promise<FloorLayoutResponse | null> {
    const floor = await this.db.floor.findUnique({
      where: { id: floorId },
      include: {
        desks: {
          where: { is_active: true },
          orderBy: { code: 'asc' }
        },
        meeting_rooms: {
          where: { is_active: true },
          orderBy: { name: 'asc' }
        }
      }
    });

    if (!floor || !floor.is_active) {
      return null;
    }

    return {
      floor_id: floor.id,
      dimensions: {
        width: 1200,
        height: 800
      },
      desks: floor.desks.map((d: { id: string; code: string; x_pos: unknown; y_pos: unknown; width: unknown; height: unknown }) => ({
        id: d.id,
        code: d.code,
        x: Number(d.x_pos),
        y: Number(d.y_pos),
        width: Number(d.width),
        height: Number(d.height)
      })),
      rooms: floor.meeting_rooms.map((r: { id: string; name: string; capacity: number; x_pos: unknown; y_pos: unknown; width: unknown; height: unknown }) => ({
        id: r.id,
        name: r.name,
        capacity: r.capacity,
        x: Number(r.x_pos),
        y: Number(r.y_pos),
        width: Number(r.width),
        height: Number(r.height)
      }))
    };
  }

  /**
   * Retrieves space availability for given date and time range.
   * Strictly masks email, phone, and employee ID to adhere to DPDP and Section 7 peer privacy rule.
   */
  async getFloorAvailability(
    floorId: string,
    date: string,
    startTime: string,
    endTime: string
  ): Promise<FloorAvailabilityResponse | null> {
    const floor = await this.db.floor.findUnique({
      where: { id: floorId },
      include: {
        desks: { where: { is_active: true } },
        meeting_rooms: { where: { is_active: true } }
      }
    });

    if (!floor || !floor.is_active) {
      return null;
    }

    const bookingDate = new Date(`${date}T00:00:00.000Z`);

    // Fetch confirmed bookings overlapping the requested interval [startTime, endTime)
    const overlappingBookings = await this.db.booking.findMany({
      where: {
        floor_id: floorId,
        booking_date: bookingDate,
        status: 'confirmed',
        AND: [
          { start_time: { lt: endTime } },
          { end_time: { gt: startTime } }
        ]
      }
    });

    const bookingByResourceId = new Map<string, { user_id: string }>();
    for (const b of overlappingBookings) {
      bookingByResourceId.set(b.resource_id, { user_id: b.user_id });
    }

    const spaces: SpaceAvailability[] = [];

    // Check desks
    for (const desk of floor.desks) {
      const activeBooking = bookingByResourceId.get(desk.id);
      if (activeBooking) {
        const displayName = await this.userDirectory.getUserPublicName(activeBooking.user_id);
        spaces.push({
          resource_id: desk.id,
          resource_type: 'desk',
          status: 'booked',
          booker_display_name: displayName
        });
      } else {
        spaces.push({
          resource_id: desk.id,
          resource_type: 'desk',
          status: 'available',
          booker_display_name: null
        });
      }
    }

    // Check meeting rooms
    for (const room of floor.meeting_rooms) {
      const activeBooking = bookingByResourceId.get(room.id);
      if (activeBooking) {
        const displayName = await this.userDirectory.getUserPublicName(activeBooking.user_id);
        spaces.push({
          resource_id: room.id,
          resource_type: 'room',
          status: 'booked',
          booker_display_name: displayName
        });
      } else {
        spaces.push({
          resource_id: room.id,
          resource_type: 'room',
          status: 'available',
          booker_display_name: null
        });
      }
    }

    return {
      floor_id: floor.id,
      date,
      start_time: startTime,
      end_time: endTime,
      spaces
    };
  }
}
