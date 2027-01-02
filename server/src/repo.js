// Persistence layer: MongoDB collections, indexes, seeding and write-back.
import { createHash } from 'node:crypto';
import { db as memory, resetMemory } from './store.js';
import { seed } from './seed.js';

export const COLLECTIONS = [
    'tenants', 'users', 'student_profiles', 'skills', 'student_skills', 'companies',
    'drives', 'applications', 'interview_rounds', 'audit_logs', 'subscription_plans', 'tenant_subscriptions',
    'assessment_attempts', 'assessment_settings', 'aptitude_attempts', 'coding_attempts', 'mentors', 'bookings', 'announcements', 'recruiter_links',
    'credit_unlocks', 'credit_ledger', 'notifications', 'payments', 'temp_passwords', 'tickets',
    'platform_settings',
];

// Memory array -> collection name, and back.
const TABLES = {
    tenants: 'tenants',
    users: 'users',
    students: 'student_profiles',
    skills: 'skills',
    studentSkills: 'student_skills',
    companies: 'companies',
    drives: 'drives',
    applications: 'applications',
    rounds: 'interview_rounds',
    auditLogs: 'audit_logs',
    announcements: 'announcements',
    recruiterLinks: 'recruiter_links',
    mentors: 'mentors',
    bookings: 'bookings',
    creditUnlocks: 'credit_unlocks',
    creditLedger: 'credit_ledger',
    notifications: 'notifications',
    payments: 'payments',
    attempts: 'assessment_attempts',
    aptitudeAttempts: 'aptitude_attempts',
    codingAttempts: 'coding_attempts',
    assessmentSettings: 'assessment_settings',
    plans: 'subscription_plans',
    subscriptions: 'tenant_subscriptions',
    tempPasswords: 'temp_passwords',
    tickets: 'tickets',
    platformSettings: 'platform_settings',
};

// Composite indexes lead with tenant_id on every tenant-owned collection.
const INDEXES = [
    // Documents use camelCase fields; tenant_id from the specification is tenantId here.
    // Accounts with no email at all are allowed now (a college can enrol a student who
    // has none), so the unique index must ignore empty addresses.
    ['users', { tenantId: 1, email: 1 }, { unique: true, name: 'users_tenant_email_unique', partialFilterExpression: { tenantId: { $type: 'string' }, email: { $gt: '' } } }],
    ['users', { tenantId: 1, role: 1 }, {}],
    ['temp_passwords', { userId: 1, usedAt: 1 }, {}],
    ['student_profiles', { tenantId: 1, rollNo: 1 }, { unique: true }],
    ['student_profiles', { tenantId: 1, branch: 1 }, {}],
    ['student_skills', { tenantId: 1, studentId: 1, skillId: 1 }, { unique: true }],
    ['student_skills', { tenantId: 1, badgeStatus: 1 }, {}],
    ['drives', { tenantId: 1, status: 1 }, {}],
    ['drives', { tenantId: 1, createdAt: -1 }, {}],
    ['applications', { tenantId: 1, driveId: 1, studentId: 1 }, { unique: true }],
    ['applications', { tenantId: 1, currentStage: 1 }, {}],
    ['interview_rounds', { tenantId: 1, applicationId: 1 }, {}],
    ['audit_logs', { tenantId: 1, createdAt: -1 }, {}],
    ['tenants', { domain: 1 }, { unique: true }],
    ['tenant_subscriptions', { tenantId: 1, status: 1 }, {}],
    ['recruiter_links', { userId: 1, tenantId: 1 }, { unique: true }],
    ['recruiter_links', { tenantId: 1, status: 1 }, {}],
    ['tickets', { tenantId: 1, status: 1 }, {}],
    ['tickets', { raisedByUserId: 1, updatedAt: -1 }, {}],
    ['notifications', { userId: 1, createdAt: -1 }, {}],
    ['notifications', { userId: 1, readAt: 1 }, {}],
];

export async function ensureSchema(mongoDb) {
    // The email index changed shape: it used to treat "" as an address, so two
    // no-email students in one college would collide. Drop the old one once.
    try { await mongoDb.collection('users').dropIndex('tenantId_1_email_1'); } catch { /* already gone */ }
    for (const [name, spec, options] of INDEXES) {
        await mongoDb.collection(name).createIndex(spec, options);
    }
}

export async function isEmpty(mongoDb) {
    return (await mongoDb.collection('tenants').countDocuments()) === 0;
}

// A fingerprint of what was last written per collection, so a normal save only
// writes the one or two collections that actually changed instead of all of them.
const written = new Map();

const fingerprint = (rows) => createHash('sha1').update(JSON.stringify(rows)).digest('hex');

async function writeCollection(mongoDb, key, name, rows) {
    const col = mongoDb.collection(name);
    await col.deleteMany({});
    if (rows.length) {
        await col.insertMany(rows.map((row) => {
            const { _id, ...rest } = row;
            return rest;
        }));
    }
    written.set(name, fingerprint(rows));
}

/** Copy the whole in-memory working set into MongoDB (bulk replace per collection). */
export async function persistAll(mongoDb) {
    for (const [key, name] of Object.entries(TABLES)) {
        await writeCollection(mongoDb, key, name, memory[key] || []);
    }
}

/**
 * Write back only the collections whose contents changed since the last write.
 * A stage move touches applications (and maybe audit_logs), not all twenty collections,
 * which is what made a save feel slow on a hosted database.
 */
export async function persistChanged(mongoDb) {
    for (const [key, name] of Object.entries(TABLES)) {
        const rows = memory[key] || [];
        if (written.get(name) === fingerprint(rows)) continue;
        await writeCollection(mongoDb, key, name, rows);
    }
}

/** Load MongoDB into the in-memory working set the API reads from. */
export async function loadAll(mongoDb) {
    for (const [key, name] of Object.entries(TABLES)) {
        const rows = await mongoDb.collection(name).find({}).toArray();
        memory[key] = rows.map(({ _id, ...rest }) => rest);
        written.set(name, fingerprint(memory[key]));
    }
    return memory;
}

/** First run: seed the database, then load it. */
export async function seedIfEmpty(mongoDb, log = console.log) {
    if (await isEmpty(mongoDb)) {
        log('[db] empty database, seeding the demo data');
        resetMemory();
        seed();
        await persistAll(mongoDb);
        log(`[db] seeded ${memory.tenants.length} colleges and ${memory.students.length} students`);
    }
    await loadAll(mongoDb);
}

/** Reset demo data: wipe the collections and write the seed back. */
export async function resetToSeed(mongoDb) {
    resetMemory();
    seed();
    await persistAll(mongoDb);
    await loadAll(mongoDb);
    return {
        tenants: memory.tenants.length,
        students: memory.students.length,
        drives: memory.drives.length,
        applications: memory.applications.length,
    };
}
