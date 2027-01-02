// In-memory data store for the multi-tenant campus placement platform.
// Every tenant-owned row carries tenant_id; the API derives it from the session.
import { scryptSync, randomBytes, timingSafeEqual, randomUUID, createHash, createHmac } from 'node:crypto';

let seq = 1000;
export const nextId = (prefix) => `${prefix}-${++seq}`;

export const db = {
  tenants: [],
  users: [],
  students: [],
  skills: [],
  studentSkills: [],
  companies: [],
  drives: [],
  applications: [],
  rounds: [],
  auditLogs: [],
  plans: [],
  subscriptions: [],
  announcements: [], // platform announcements written by the super admin
  recruiterLinks: [], // one row per recruiter + college pair: pending, approved or rejected by that college
  mentors: [], // mentor profiles: expertise, rate, availability slots, payout balance
  bookings: [], // paid mentor sessions with a simulated escrow state
  creditUnlocks: [], // one row per company + drive whose shortlist a credit unlocked
  creditLedger: [], // every credit movement with the balance it left behind
  notifications: [], // one row per user-facing notification, newest last
  payments: [], // one row per successful payment, the source of every receipt
  tempPasswords: [], // short-lived passwords a college generates for one student account
  tickets: [], // support requests and complaints, with their thread and event log
  // Who the platform's private action notices go to. Null means "the student who
  // reported it"; a user id means that one person instead.
  platformSettings: [{ id: 'default', notifyUserId: null, updatedAt: null, updatedBy: null }],
  assessments: new Map(), // token -> { id, userId, skillId, startedAt, expiresAt, issued }
  lastPicks: new Map(), // 'userId:skillId' -> the question indexes of that student's last paper
  attempts: [], // finished assessment attempts, newest last
  aptitudeAttempts: [], // finished general aptitude tests, newest last
  codingAttempts: [], // coding practice submissions, newest last
  assessmentSettings: [{ id: 'default', bankSize: 5, passThreshold: 67, timeLimitMinutes: 10, cooldownMinutes: 60, maxAttempts: 3 }],
  sessions: new Map(), // token -> { userId, issuedAt, expiresAt }
  loginAttempts: new Map(), // email -> { count, lockedUntil }
  passwordResets: new Map(), // sha256(token) -> { userId, tenantId, expiresAt, usedAt }
  otps: new Map(), // 'purpose:email' -> { code, expiresAt, attempts, usedAt }
  resetRate: new Map(), // 'email:x' | 'ip:y' -> { count, until }
};

/** Clears the working set so the seed can be rebuilt from scratch. */
export function resetMemory() {
  db.tenants = [];
  db.users = [];
  db.students = [];
  db.skills = [];
  db.studentSkills = [];
  db.companies = [];
  db.drives = [];
  db.applications = [];
  db.rounds = [];
  db.auditLogs = [];
  db.plans = [];
  db.subscriptions = [];
  db.announcements = [];
  db.recruiterLinks = [];
  db.mentors = [];
  db.bookings = [];
  db.creditUnlocks = [];
  db.creditLedger = [];
  db.notifications = [];
  db.tempPasswords = [];
  db.assessments.clear();
  db.lastPicks.clear();
  db.attempts = [];
  db.aptitudeAttempts = [];
  db.codingAttempts = [];
  db.sessions.clear();
  db.loginAttempts.clear();
  db.passwordResets.clear();
  db.otps.clear();
  db.resetRate.clear();
}

// ---------------------------------------------------------------- passwords
export function hashPassword(plain) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(plain, salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(plain, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, salt, hash] = stored.split('$');
  const candidate = scryptSync(plain, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

// ---------------------------------------------------------------- sessions
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

// A token has to keep working on a serverless host, where the next request can land
// on a different instance that never saw this session table. So the token carries its
// own signature and expiry, and any instance can check it without shared storage.
const sessionSecret = () => {
  const explicit = String(process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const stable = process.env.MONGODB_URI || process.env.MONGO_URI || 'campus-placement-local';
  return createHash('sha256').update(`cpp-session:${stable}`).digest('hex');
};

const signSession = (payload) => createHmac('sha256', sessionSecret()).update(payload).digest('base64url');

export function createSession(userId) {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  const token = `${payload}.${signSession(payload)}`;
  // Kept as a cache so this instance does not have to re-check the signature.
  db.sessions.set(token, { userId, issuedAt: Date.now(), expiresAt });
  return token;
}

export function readSession(token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length === 3) {
    const [userId, expiresRaw, signature] = parts;
    const expected = signSession(`${userId}.${expiresRaw}`);
    const given = Buffer.from(signature);
    const want = Buffer.from(expected);
    if (given.length === want.length && timingSafeEqual(given, want)) {
      const expiresAt = Number(expiresRaw);
      if (Number.isFinite(expiresAt) && expiresAt > Date.now()) {
        const user = db.users.find((u) => u.id === userId);
        if (user) return { session: { userId, issuedAt: expiresAt - SESSION_TTL_MS, expiresAt }, user };
      }
    }
  }
  const s = db.sessions.get(token);
  if (!s) return null;
  if (s.expiresAt < Date.now()) { db.sessions.delete(token); return null; }
  const user = db.users.find((u) => u.id === s.userId);
  return user ? { session: s, user } : null;
}

export function destroySession(token) { if (token) db.sessions.delete(token); }

// ---------------------------------------------------------------- helpers
export const findUser = (id) => db.users.find((u) => u.id === id) || null;
export const findTenant = (id) => db.tenants.find((t) => t.id === id) || null;
export const findStudentByUser = (userId) => db.students.find((s) => s.userId === userId) || null;
export const findStudent = (id) => db.students.find((s) => s.id === id) || null;
export const findDrive = (id) => db.drives.find((d) => d.id === id) || null;
export const findApplication = (id) => db.applications.find((a) => a.id === id) || null;
export const findCompany = (id) => db.companies.find((c) => c.id === id) || null;
export const findSkill = (id) => db.skills.find((s) => s.id === id) || null;
export const findPlan = (id) => db.plans.find((p) => p.id === id) || null;
export const findMentor = (id) => db.mentors.find((m) => m.id === id) || null;
export const findMentorByUser = (userId) => db.mentors.find((m) => m.userId === userId) || null;
export const findBooking = (id) => db.bookings.find((b) => b.id === id) || null;

export const tenantRows = (rows, tenantId) => rows.filter((r) => r.tenantId === tenantId);

export function studentName(studentId) {
  const s = findStudent(studentId);
  if (!s) return 'Unknown student';
  const u = findUser(s.userId);
  return u ? u.name : s.rollNo;
}

export function tenantName(tenantId) {
  const t = findTenant(tenantId);
  return t ? t.name : 'Unknown college';
}

// ---------------------------------------------------------------- audit
export function audit({ tenantId, actorUserId, action, entityType, entityId, metadata = {} }) {
  const row = {
    id: nextId('aud'),
    tenantId: tenantId || null,
    actorUserId: actorUserId || null,
    actorName: actorUserId ? (findUser(actorUserId)?.name || 'system') : 'system',
    actorRole: actorUserId ? (findUser(actorUserId)?.role || 'system') : 'system',
    action,
    entityType,
    entityId,
    metadata,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.push(row);
  return row;
}

// Tenant-prefixed object storage path. Served only through an authenticated,
// tenant-checked route, so a path from one college never resolves for another.
export function storagePath(tenantId, kind, filename) {
  const safe = String(filename || 'file').replace(/[^A-Za-z0-9._-]/g, '_');
  return `/${tenantId}/${kind}/${randomUUID()}-${safe}`;
}
