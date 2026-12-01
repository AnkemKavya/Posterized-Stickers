import '../config/env.js';
import {
  connectToDatabase,
  seedDatabase,
  closeDatabaseConnection
} from './database.js';

async function runSeed() {
  const resetPrices = process.argv.includes('--reset-prices');
  try {
    const { db } = await connectToDatabase({ skipAutoSeed: true });
    const summary = await seedDatabase(db, {
      upsertMissingProducts: true,
      resetPrices,
      seedOrders: true
    });

    console.log('[Seed] MongoDB seeding completed successfully:');
    console.log(`  - Database: ${db.databaseName}`);
    console.log(`  - Admin seeded: ${summary.adminCreated ? 'Yes (new)' : 'Already exists'}`);
    console.log(`  - Products inserted: ${summary.productsInserted}, updated: ${summary.productsUpdated}`);
    console.log(`  - Add-ons inserted: ${summary.addonsInserted}, updated: ${summary.addonsUpdated}`);
    console.log(`  - Order requests inserted: ${summary.ordersInserted}`);
  } catch (err) {
    console.error('[Seed] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await closeDatabaseConnection();
  }
}

runSeed();
