// npm run db:reset - wipes the database and writes the demo seed back.
import { connectDatabase } from './mongo.js';
import { ensureSchema, resetToSeed } from './repo.js';

const { client, db, mode, stopEmbedded } = await connectDatabase();
await ensureSchema(db);
const counts = await resetToSeed(db);
console.log(`[db] reset (${mode}):`, counts);
await client.close();
if (stopEmbedded) await stopEmbedded();
process.exit(0);
