import { prisma } from '../lib/db/prisma';

export interface PaginationOptions {
  limit?: number;
  offset?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/**
 * Normalizes limit and offset parameters to protect against unbounded database queries.
 */
export function normalizePagination(options?: PaginationOptions): { limit: number; offset: number } {
  let limit = options?.limit !== undefined ? Number(options.limit) : DEFAULT_LIMIT;
  let offset = options?.offset !== undefined ? Number(options.offset) : 0;

  if (isNaN(limit) || limit < 1) {
    limit = DEFAULT_LIMIT;
  } else if (limit > MAX_LIMIT) {
    limit = MAX_LIMIT;
  }

  if (isNaN(offset) || offset < 0) {
    offset = 0;
  }

  return { limit, offset };
}

/**
 * Executes a paginated query on bookings with strict limit and offset constraints.
 */
export async function listBookingsWithPagination(
  whereClause: Record<string, any> = {},
  options?: PaginationOptions
): Promise<PaginatedResult<any>> {
  const { limit, offset } = normalizePagination(options);

  const [total, data] = await Promise.all([
    prisma.booking.count({ where: whereClause }),
    prisma.booking.findMany({
      where: whereClause,
      take: limit,
      skip: offset,
      orderBy: [{ booking_date: 'desc' }, { start_time: 'desc' }],
      include: {
        floor: true
      }
    })
  ]);

  return {
    data,
    total,
    limit,
    offset
  };
}
