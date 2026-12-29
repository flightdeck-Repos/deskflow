import { seedDatabase } from '../src/lib/db/seed';
import { closePool } from '../src/lib/db/pool';

/**
 * Standalone seeding runner script.
 */
export async function runSeed(): Promise<void> {
  try {
    const result = await seedDatabase();
    console.log(
      `Database seeded successfully: ${result.usersCount} users, ${result.floorsCount} floors, ${result.desksCount} desks, ${result.roomsCount} rooms.`
    );
  } catch (error) {
    console.error('Database seeding failed:', error);
    throw error;
  } finally {
    await closePool();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
