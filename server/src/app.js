// The Express app, built from a database handle so it can be used two ways:
//   - server/src/index.js listens on a port (his PC, and any Node host)
//   - api/index.js runs it as a serverless function (Vercel)
// Nothing here opens a port or reads the filesystem for the client build unless
// asked to, which is what lets the serverless path skip both.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { api, attachPersistence } from './routes.js';
import { persistChanged, resetToSeed } from './repo.js';
import { uploadInfo } from './cleanup.js';
import { resumeStorageInfo, logoStorageInfo } from './storage.js';
import { notificationInfo, attachPrefReader } from './notify.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '../../client/dist/client/browser');

/**
 * @param {{ db: import('mongodb').Db, mode: string, serveClient?: boolean }} options
 */
export function createApp({ db, mode, serveClient = true }) {
    attachPersistence({
        resetToSeed: () => resetToSeed(db),
        // Auth reads and writes the user row straight in the database. A serverless
        // instance keeps the whole working set in memory from its cold start, so a
        // password changed by another instance is not in this one's copy.
        readUsersByEmail: (email) => db.collection('users').find({ email }).toArray(),
        readUserById: (id) => db.collection('users').findOne({ id }),
        setUserPassword: (id, passwordHash) =>
            db.collection('users').updateOne({ id }, { $set: { passwordHash } }),
        // Temporary passwords a college hands to one student. Read and written in the
        // database so any instance can check and burn them.
        readTempPasswords: (userId) => db.collection('temp_passwords').find({ userId }).sort({ createdAt: -1 }).limit(10).toArray(),
        markTempPasswordUsed: (id, usedAt) => db.collection('temp_passwords').updateOne({ id }, { $set: { usedAt } }),
        setPasswordGate: (id, mustSetPassword) =>
            db.collection('users').updateOne({ id }, { $set: { mustSetPassword } }),
        // An email added later by the college must be visible to every instance, or a
        // code requested on one instance would be looked up on another without it.
        setUserEmail: (id, email) =>
            db.collection('users').updateOne({ id }, { $set: { email, emailVerified: true } }),
        readUserByIdFresh: (id) => db.collection('users').findOne({ id }),
        // The college's verify click is a decision, so it is written straight to the
        // database: a second instance must not answer with the old status.
        setStudentVerified: (id, profileVerified) =>
            db.collection('students').updateOne({ id }, { $set: { profileVerified } }),
        // A person's mail switches are a decision too, so they are written straight
        // to the database rather than waiting for the end-of-request write-back.
        setUserEmailPrefs: (id, emailPrefs) =>
            db.collection('users').updateOne({ id }, { $set: { emailPrefs } }),
    });

    // Mail asks the database for the recipient's switches, not this instance's copy:
    // a switch turned off on another instance must be honoured here too.
    attachPrefReader(async (email, tenantId) => {
        const safe = String(email).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const byEmail = { email: { $regex: `^${safe}$`, $options: 'i' } };
        const row = await db.collection('users').findOne(tenantId ? { ...byEmail, tenantId } : byEmail);
        return row || null;
    });

    const app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '256kb' }));

    app.use((_req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://res.cloudinary.com; script-src 'self'; connect-src 'self'; worker-src 'self' blob:; child-src 'self' blob:");
        next();
    });

    // Every change is written back to MongoDB before the response leaves, so a
    // restart (or a cold start) never loses a registration, a stage move or a plan change.
    app.use('/api/v1', (req, res, next) => {
        if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
        const sendJson = res.json.bind(res);
        res.json = (body) => {
            persistChanged(db)
                .catch((err) => console.error('[db] write failed:', err.message))
                .finally(() => sendJson(body));
            return res;
        };
        next();
    });

    // This endpoint is public, so it reports states and never settings: no database URI
    // or host, no mail address, no SMTP host, no cloud name. Anything here is readable
    // by anyone who opens the URL.
    app.get('/api/health', (_req, res) => res.json({
        ok: true,
        service: 'campus-placement-api',
        version: '3.2.1',
        database: mode,
        resumes: { mode: resumeStorageInfo().mode },
        logos: { mode: logoStorageInfo().mode },
        notifications: notificationInfo(),
        uploads: uploadInfo(),
    }));
    app.use('/api/v1', api);

    // Static hosting of the built Angular app is for the plain Node server only.
    // On Vercel the files are served from the static output directory instead.
    if (serveClient && fs.existsSync(clientDir)) {
        app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
        app.get('*', (req, res, next) => {
            if (req.path.startsWith('/api/')) return next();
            res.sendFile(path.join(clientDir, 'index.html'));
        });
    }

    app.use((err, _req, res, _next) => {
        if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large. Resumes must be 5 MB or smaller.' });
        if (err?.type === 'encoding.unsupported' || err?.status === 415) return res.status(415).json({ error: 'Send the resume as application/pdf' });
        console.error('[api]', err.message);
        res.status(500).json({ error: 'Something went wrong on the server' });
    });

    return app;
}
