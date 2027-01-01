// Vercel serverless entry point: every /api/* request lands here.
//
// The database connection is created once per warm instance and reused, because
// serverless has no long-running process to keep it alive. Nothing here opens a
// port: Vercel calls the exported handler.
import { connectDatabase } from '../server/src/mongo.js';
import { ensureSchema, seedIfEmpty } from '../server/src/repo.js';
import { createApp } from '../server/src/app.js';

let appPromise = null;

function getApp() {
    if (!appPromise) {
        appPromise = (async () => {
            const { db, mode, uri } = await connectDatabase({ log: () => undefined });
            await ensureSchema(db);
            await seedIfEmpty(db);
            return createApp({ db, mode, uri, serveClient: false });
        })().catch((err) => {
            appPromise = null;
            throw err;
        });
    }
    return appPromise;
}

export default async function handler(req, res) {
    try {
        const app = await getApp();
        return app(req, res);
    } catch (err) {
        console.error('[api] init failed:', err.message);
        res.statusCode = 503;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: 'The API could not reach its database. Check MONGODB_URI.' }));
    }
}
