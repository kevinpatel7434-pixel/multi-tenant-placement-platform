// Local and long-running Node entry point. Opens a port and serves the built
// Angular app; the serverless entry point is api/index.js instead.
import './load-env.js';
import { connectDatabase } from './mongo.js';
import { ensureSchema, seedIfEmpty } from './repo.js';
import { createApp } from './app.js';
import { migrateLegacyUploads } from './storage.js';
import { startUploadCleanup } from './cleanup.js';

const { client, db, mode, uri, stopEmbedded } = await connectDatabase();
await ensureSchema(db);
await seedIfEmpty(db);
migrateLegacyUploads();

const app = createApp({ db, mode, uri, serveClient: true });
const port = process.env.PORT || 3000;
startUploadCleanup(db);
const server = app.listen(port, () => console.log(`Campus placement platform on http://localhost:${port} (MongoDB: ${mode})`));

async function shutdown() {
    server.close();
    await client.close().catch(() => undefined);
    if (stopEmbedded) await stopEmbedded().catch(() => undefined);
    process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
