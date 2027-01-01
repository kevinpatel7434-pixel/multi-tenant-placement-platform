// MongoDB connection for the placement platform.
//
// Order of attempts:
//   1. MONGODB_URI (Vercel, Atlas) or MONGO_URI from .env (a local mongod or an
//      Atlas cluster). When either is set we never fall back to the embedded
//      database: a hosted deployment must fail loudly rather than start a
//      throwaway local one.
//   2. An embedded MongoDB that keeps its data on disk, so the project runs on
//      a plain PC with no database server installed.
// The mode that ended up being used is logged and returned.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(serverRoot, '.env'), quiet: true });

export const DB_NAME = process.env.MONGO_DB || 'campus_placement';
const DEFAULT_URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
const DATA_DIR = process.env.MONGO_DATA_DIR ? path.resolve(process.env.MONGO_DATA_DIR) : path.join(serverRoot, '.mongo-data');
// The binary that the install step downloaded is reused from the npm cache;
// setting MONGO_BIN_DIR keeps it somewhere else if you prefer.
const BIN_DIR = process.env.MONGO_BIN_DIR ? path.resolve(process.env.MONGO_BIN_DIR) : null;

async function tryConnect(uri, timeoutMs) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: timeoutMs, connectTimeoutMS: timeoutMs });
    await client.connect();
    await client.db(DB_NAME).command({ ping: 1 });
    return client;
}

export async function connectDatabase({ log = console.log } = {}) {
    const hostedUri = process.env.MONGODB_URI || '';
    const legacyUri = process.env.MONGO_URI || '';
    const uri = hostedUri || legacyUri || DEFAULT_URI;
    const wantEmbedded = String(process.env.MONGO_EMBEDDED ?? 'true') !== 'false';
    const isLocalUri = /^mongodb(?:\+srv)?:\/\/(?:127\.0\.0\.1|localhost)(?:[:/]|$)/i.test(uri);
    const explicit = hostedUri || (!isLocalUri && legacyUri ? legacyUri : '') || (!wantEmbedded ? uri : '');

    try {
        const client = await tryConnect(uri, Number(process.env.MONGO_TIMEOUT_MS || 1500));
        log(`[db] connected to MongoDB at ${uri.replace(/\/\/[^@]*@/, '//***@')}`);
        return { client, db: client.db(DB_NAME), mode: 'external', uri };
    } catch (err) {
        if (explicit) {
            throw new Error(`Could not reach the database at MONGODB_URI/MONGO_URI (${err.message.split('\n')[0]}). Fix the connection string; the app will not start an embedded database when a URI is set.`);
        }
        if (!wantEmbedded) throw err;
        log(`[db] no MongoDB at ${uri} (${err.message.split('\n')[0]})`);
        log('[db] starting the embedded MongoDB, data in ' + DATA_DIR);
    }

    const { MongoMemoryServer } = await import('mongodb-memory-server');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const mem = await MongoMemoryServer.create({
        instance: { dbPath: DATA_DIR, storageEngine: 'wiredTiger', port: Number(process.env.MONGO_EMBEDDED_PORT || 0) },
        binary: BIN_DIR ? { downloadDir: BIN_DIR } : {},
    });
    const embeddedUri = mem.getUri(DB_NAME);
    const client = await tryConnect(embeddedUri, 10000);
    log(`[db] embedded MongoDB is up at ${embeddedUri} (data: ${DATA_DIR})`);
    return { client, db: client.db(DB_NAME), mode: 'embedded', uri: embeddedUri, stopEmbedded: () => mem.stop({ doCleanup: false }) };
}
