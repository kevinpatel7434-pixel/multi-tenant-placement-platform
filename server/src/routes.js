// REST API v1. Tenant scoping is derived from the session on every request and
// never read from a request body or query string.
import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import {
  db, nextId, verifyPassword, hashPassword, createSession, readSession, destroySession,
  findUser, findTenant, findStudentByUser, findStudent, findDrive, findApplication,
  findCompany, findSkill, findPlan, audit, storagePath, findMentor, findMentorByUser, findBooking,
} from './store.js';
import {
  evaluateEligibility, readiness, analyticsOverview, placementCsv, naacReport, canTransition,
  DRIVE_CATEGORIES, aptitudeIsCompulsory, driveNeedsAptitude,
  issueAssessment, gradeAssessment, assessmentSettings, STAGES, STAGE_LABELS, NEXT_STAGES,
} from './engines.js';
import { putResume, putMarksheet, removeResume, signedResumeUrl, resumeDownloadUrl, cachedResumePath, localResumePath, looksLikePdf, resumeStorageInfo, putLogo, removeLogo, localLogoPath, seedLogoPath, logoHref, logoStorageInfo, looksLikeLogo, LOGO_LIMIT, putPhoto, removePhoto, photoHref, photoBytes, looksLikePhoto, PHOTO_LIMIT } from './storage.js';
import {
  COMMISSION_PCT, GRACE_MINUTES, CANCEL_WINDOW_MINUTES, bookingCard, cancelBooking, createBooking,
  joinBooking, mentorCard, settleDue, split,
} from './mentoring.js';
import { sendEmail, sendSms, smtpConfigured, smsConfigured, appUrl, notificationInfo, mailConfig, verifyMailer, sendTestMail, normalizeEmailPrefs, EMAIL_PREF_KEYS, EMAIL_PREF_GROUPS, EMAIL_PREF_LABELS, DEFAULT_EMAIL_PREFS } from './notify.js';
import { OTP_PURPOSES, issueOtp, consumeOtp, deliverOtp, auditOtp } from './otp.js';
import { aptitudeRoutes } from './aptitude.js';
import { answerQuestion } from './assistant.js';
import { createZip } from './zip.js';
import { readFileSync } from 'node:fs';

export const api = express.Router();

// Set by index.js once MongoDB is connected, so the reset endpoint can rebuild
// the database without the routes knowing about the driver.
let persistence = null;
export function attachPersistence(handle) { persistence = handle; }

const COOKIE = 'cpp_session';

// ---------------------------------------------------------------- drive credits
// Recruiters post drives for free and spend credits on two actions: unlocking a
// drive's shortlist (1 credit) and extending an offer (2 credits). The numbers
// here are the only place they are defined. Nothing is charged anywhere: every
// movement is simulated and says so in the ledger.
const CREDIT_PRICE = 500;                                  // rupees per credit
const CREDIT_COSTS = { shortlistUnlock: 1, offer: 2 };
const CREDIT_PACKS = [
  { id: 'pack-5', credits: 5, price: 2500, perCredit: 500, label: '5 credits', note: 'Standard rate' },
  { id: 'pack-15', credits: 15, price: 6750, perCredit: 450, label: '15 credits', note: '10% off per credit' },
  { id: 'pack-40', credits: 40, price: 16000, perCredit: 400, label: '40 credits', note: '20% off per credit' },
];
const creditsOf = (companyId) => {
  const company = findCompany(companyId);
  return company ? Number(company.credits || 0) : 0;
};
const unlockedDrive = (companyId, driveId) => db.creditUnlocks.some((u) => u.companyId === companyId && u.driveId === driveId);
function moveCredits({ companyId, userId, delta, kind, note }) {
  const company = findCompany(companyId);
  if (!company) return { ok: false, balance: 0 };
  const balance = Number(company.credits || 0);
  if (delta < 0 && balance + delta < 0) return { ok: false, balance };
  company.credits = balance + delta;
  const entry = { id: nextId('cl'), companyId, userId, delta, balanceAfter: company.credits, kind, note, at: new Date().toISOString(), simulated: true };
  db.creditLedger.push(entry);
  audit({ tenantId: null, actorUserId: userId, action: `credits.${kind}`, entityType: 'company', entityId: companyId, metadata: { delta, balanceAfter: company.credits, note, simulated: true } });
  return { ok: true, balance: company.credits, entry };
}
const tokenOf = (req) => {
  const header = req.get('authorization') || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  const cookie = req.get('cookie') || '';
  const match = cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  return match ? match.slice(COOKIE.length + 1) : null;
};

function authenticate(req, res, next) {
  const found = readSession(tokenOf(req));
  if (!found) return res.status(401).json({ error: 'Not signed in' });
  const { user } = found;
  if (user.status !== 'active') return res.status(403).json({ error: 'Account is not active' });
  // A mentor exists as a user the moment they sign up, but cannot sign in until
  // the platform administrator approves the profile.
  if (user.role === 'mentor') {
    const profile = findMentorByUser(user.id);
    if (!profile || profile.status !== 'active') {
      const declined = profile && profile.status === 'rejected';
      return res.status(403).json({
        error: declined
          ? `Your mentor application was declined${profile.reason ? `: ${profile.reason}` : '.'}`
          : 'Your mentor account is still under review. You can sign in once the platform administrator approves it.',
        code: 'MENTOR_NOT_APPROVED',
      });
    }
  }
  const tenant = user.tenantId ? findTenant(user.tenantId) : null;
  if (tenant && tenant.status === 'suspended') {
    return res.status(403).json({ error: `${tenant.name} is suspended. Contact the platform administrator.` });
  }
  // A temporary password gets the account as far as setting a real one, and no further.
  if (user.mustSetPassword) {
    const allowed = ['/auth/set-password', '/auth/me', '/auth/logout'];
    if (!allowed.includes(req.path)) {
      return res.status(403).json({
        error: 'Set a new password before using the app. The temporary password cannot be kept.',
        code: 'PASSWORD_SET_REQUIRED',
      });
    }
  }
  req.user = user;
  req.tenant = tenant;
  req.tenantId = tenant ? tenant.id : null;
  next();
}

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: `Role ${req.user.role} cannot use this endpoint` });
  next();
};

// Expired or trial-ended subscriptions fall back to read-only for the college.
function requireActivePlan(req, res, next) {
  if (req.user.role === 'super_admin' || req.user.role === 'recruiter') return next();
  const sub = db.subscriptions.find((s) => s.tenantId === req.tenantId && ['active', 'trial'].includes(s.status));
  if (!sub) return res.status(402).json({ error: 'Subscription expired. The college is in read-only mode until the plan is renewed.' });
  next();
}

// ---------------------------------------------------------------------- mail
// Is real mail delivery wired up, and does it actually work? The status route
// opens a real connection and authenticates; it never sends. The test route sends
// one message through the same helper every OTP and notification uses, and
// returns what the mail server said - a failure is reported as a failure.
api.get('/mail/status', authenticate, requireRole('tpo', 'super_admin'), async (_req, res) => {
  const check = await verifyMailer();
  res.json({
    configured: check.configured,
    reachable: check.ok,
    error: check.error,
    config: check.config,
  });
});

api.post('/mail/test', authenticate, requireRole('tpo', 'super_admin'), async (req, res) => {
  const to = String(req.body?.to || req.user?.email || '').trim();
  if (!to || !to.includes('@')) return res.status(400).json({ error: 'A recipient email address is required.' });
  const result = await sendTestMail({ to, requestedBy: req.user?.email || null });
  const payload = {
    sent: Boolean(result.sent),
    mode: result.mode,
    to: result.to,
    subject: result.subject,
    messageId: result.messageId || null,
    serverResponse: result.response || null,
    error: result.error || null,
    config: result.config,
  };
  return res.status(result.sent ? 200 : 502).json(payload);
});

// General aptitude tests and coding practice (Module B).
aptitudeRoutes(api, { authenticate, requireRole, requireActivePlan });

// The monogram is the fallback; logoUrl is present only when the college uploaded one.
const publicTenant = (t) => ({
  id: t.id, name: t.name, domain: t.domain, status: t.status, city: t.city || '',
  branding: { ...t.settings.branding, logoUrl: logoHref(t) },
});
// photoUrl is this API's own path for the bytes; the stored asset (provider, public
// id, any provider URL) never leaves the server.
const publicUser = (u) => ({ id: u.id, role: u.role, email: u.email, name: u.name, tenantId: u.tenantId, companyId: u.companyId || null, photoUrl: photoHref(u), mustSetPassword: Boolean(u.mustSetPassword), emailPrefs: normalizeEmailPrefs(u.emailPrefs) });
const planOf = (tenantId) => {
  const sub = db.subscriptions.find((s) => s.tenantId === tenantId && ['active', 'trial'].includes(s.status)) || db.subscriptions.find((s) => s.tenantId === tenantId);
  return sub ? { ...sub, plan: findPlan(sub.planId) } : null;
};

function studentCard(student) {
  const user = findUser(student.userId);
  const skills = db.studentSkills.filter((s) => s.studentId === student.id);
  const apps = db.applications.filter((a) => a.studentId === student.id);
  return {
    ...student, name: user?.name || '', email: user?.email || '', photoUrl: photoHref(user),
    skills: skills.map((s) => ({ ...s, skillName: findSkill(s.skillId)?.name || '' })),
    readiness: readiness(student, skills),
    applications: apps.length,
    offers: apps.filter((a) => ['offer_extended', 'offer_accepted'].includes(a.currentStage)).length,
    // The file itself is never served from this card: the guarded route below decides
    // who may open it. A file that is gone from disk is reported as absent.
    resume: assetOnDisk(student.resume)
      ? { filename: student.resume.filename, bytes: student.resume.bytes, uploadedAt: student.resume.uploadedAt, provider: student.resume.provider, url: `/api/v1/resumes/${student.id}` }
      : null,
    marksheet: assetOnDisk(student.marksheet)
      ? { filename: student.marksheet.filename, bytes: student.marksheet.bytes, uploadedAt: student.marksheet.uploadedAt, url: `/api/v1/marksheets/${student.id}` }
      : null,
  };
}

// A drive without an aptitude test skips that stage entirely.
function nextStagesFor(app) {
  const drive = findDrive(app.driveId);
  const rows = NEXT_STAGES[app.currentStage] || [];
  if (drive && drive.requiresAptitude === false) return rows.filter((s2) => s2 !== 'aptitude');
  // With the test required, Shortlisted must pass through the aptitude stage first.
  if (app.currentStage === 'shortlisted') return rows.filter((s2) => s2 !== 'technical');
  return rows;
}

// The aptitude stage is a gate: leaving it needs a passed attempt for the drive's skill.
function aptitudeGate(app) {
  const drive = findDrive(app.driveId);
  if (drive && drive.requiresAptitude === false) return null;
  const skill = (drive?.requiredSkills || [])[0];
  if (!skill) return null;
  const student = findStudent(app.studentId);
  const rows = student ? db.attempts.filter((a) => a.userId === student.userId && a.skillId === skill.skillId) : [];
  // A verified badge for the same skill counts as passed, otherwise a student who
  // already earned the badge could never take the test and would be stuck here.
  const badge = student
    ? db.studentSkills.find((r) => r.studentId === student.id && r.skillId === skill.skillId && r.badgeStatus === 'verified')
    : null;
  const passed = rows.find((a) => a.passed) || (badge ? { submittedAt: badge.verifiedAt, score: badge.score } : null);
  const settings = assessmentSettings();
  return {
    skillId: skill.skillId,
    skillName: findSkill(skill.skillId)?.name || skill.skillId,
    passMark: Number(settings.passThreshold) || 67,
    attempts: rows.length,
    maxAttempts: Number(settings.maxAttempts) || 3,
    bestScore: rows.reduce((best, a) => Math.max(best, Number(a.score) || 0), 0),
    passed: !!passed,
    passedAt: passed?.submittedAt || null,
    viaBadge: !!badge && !rows.some((a) => a.passed),
    attempted: rows.length > 0,
  };
}

function applicationCard(app) {
  const drive = findDrive(app.driveId);
  const company = drive ? findCompany(drive.companyId) : null;
  const student = findStudent(app.studentId);
  const user = student ? findUser(student.userId) : null;
  const skills = db.studentSkills.filter((s) => s.studentId === app.studentId && s.badgeStatus === 'verified')
    .map((s) => ({ skillId: s.skillId, name: findSkill(s.skillId)?.name, score: s.score }));
  return {
    ...app,
    stageLabel: app.withdrawn ? 'Withdrawn by student' : (STAGE_LABELS[app.currentStage] || app.currentStage),
    nextStages: nextStagesFor(app).map((s) => ({ stage: s, label: STAGE_LABELS[s] })),
    drive: drive ? {
      id: drive.id, roleTitle: drive.roleTitle, ctc: drive.ctc, tenantId: drive.tenantId,
      companyId: drive.companyId, createdBy: drive.createdBy,
      // Needed by the application detail card to show matching vs missing skills.
      requiredSkills: (drive.requiredSkills || []).map((r) => ({ skillId: r.skillId, minScore: r.minScore, name: findSkill(r.skillId)?.name || r.skillId })),
      requiresAptitude: drive.requiresAptitude !== false,
      // The college a candidate is applying from, so the pipeline can filter by it.
      college: findTenant(drive.tenantId)?.name || '',
    } : null,
    company: company ? { id: company.id, name: company.name, industry: company.industry } : null,
    student: student ? {
      id: student.id, name: user?.name || '', rollNo: student.rollNo, branch: student.branch,
      cgpa: student.cgpa, email: user?.email || '', photoUrl: photoHref(user),
      // The general aptitude score from the test, when the student has taken it.
      generalAptitude: student.generalAptitude?.score ?? null,
      // A recruiter sees the resume only through the guarded route, and only for a
      // student who applied to one of their drives, which is exactly this card.
      resume: assetOnDisk(student.resume)
        ? { filename: student.resume.filename, bytes: student.resume.bytes, uploadedAt: student.resume.uploadedAt, provider: student.resume.provider, url: `/api/v1/resumes/${student.id}` }
        : null,
    } : null,
    verifiedSkills: skills,
    aptitude: aptitudeGate(app),
    rounds: db.rounds.filter((r) => r.applicationId === app.id).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
  };
}

// ---------------------------------------------------------------- auth
api.get('/public/plans', (_req, res) => {
  res.json({ plans: db.plans.map(({ status, ...plan }) => plan) });
});

// ---------------------------------------------------------------- public job search
// The home page's job search reads this: open drives across every college, with the
// facts a candidate needs before signing in. Nothing here is personal.
api.get('/public/jobs', (req, res) => {
  const text = String(req.query.q || '').trim().toLowerCase();
  const place = String(req.query.where || '').trim().toLowerCase();
  const rows = db.drives
    .filter((d) => d.status === 'open')
    .map((d) => {
      const company = findCompany(d.companyId);
      const tenant = findTenant(d.tenantId);
      return {
        id: d.id,
        roleTitle: d.roleTitle,
        category: d.category || '',
        ctc: Number(d.ctc) || 0,
        company: company ? company.name : 'Company',
        companyIndustry: company ? company.industry : '',
        college: tenant ? tenant.name : '',
        city: (tenant && tenant.city) || '',
        seats: Number(d.seats) || 1,
        minCgpa: Number(d.minCgpa) || 0,
        maxBacklogs: Number(d.maxBacklogs) || 0,
        branches: Array.isArray(d.allowedBranches) ? d.allowedBranches : [],
        gradYear: Number(d.gradYear) || 0,
        requiresAptitude: d.requiresAptitude !== false,
        deadline: d.deadline,
        description: String(d.description || '').slice(0, 400),
      };
    })
    .filter((r) => {
      if (text) {
        const hay = `${r.roleTitle} ${r.company} ${r.category} ${r.companyIndustry} ${r.branches.join(' ')}`.toLowerCase();
        if (!hay.includes(text)) return false;
      }
      if (place) {
        const hay = `${r.city} ${r.college}`.toLowerCase();
        if (!hay.includes(place)) return false;
      }
      return true;
    })
    .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  res.json({ jobs: rows, count: rows.length });
});

api.get('/public/tenants', (_req, res) => {
  res.json({ tenants: db.tenants.map(publicTenant) });
});


// ---------------------------------------------------------------- sign-in identifiers
// An account signs in with its email, or - for a student the college enrolled without
// one - with its roll number, which is unique inside a college. Every email-code route
// resolves the identifier through here first, so a no-email account is told plainly
// that no code can reach it instead of being promised one.
const NO_EMAIL_MESSAGE = 'This account has no email on file, so a code cannot be sent to it. Ask your college for a temporary password.';

function accountsForIdentifier(raw, tenantId = null) {
  const key = clean(raw).toLowerCase();
  if (!key) return { users: [], email: '' };
  if (key.includes('@')) {
    const users = db.users.filter((u) => (u.email || '').toLowerCase() === key && (!tenantId || u.tenantId === tenantId));
    return { users, email: key };
  }
  const rolls = db.students.filter((s) => s.rollNo.toUpperCase() === key.toUpperCase() && (!tenantId || s.tenantId === tenantId));
  const users = rolls.map((s) => findUser(s.userId)).filter(Boolean);
  const withEmail = users.find((u) => u.email);
  return { users, email: withEmail ? withEmail.email.toLowerCase() : '' };
}

api.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Enter your email or roll number, and your password' });
  const key = String(email).trim().toLowerCase();
  const attempt = db.loginAttempts.get(key);
  if (attempt && attempt.lockedUntil > Date.now()) {
    return res.status(429).json({ error: 'Too many failed attempts. Try again in a few minutes.' });
  }
  // The same address can exist at two colleges, so every account with this email
  // is a candidate and the password decides which one is signing in. An optional
  // tenantId narrows it further when the caller knows the college.
  const tenantHint = req.body?.tenantId ? String(req.body.tenantId) : null;
  // The form's one identifier field takes an email or a student's roll number.
  let candidates = accountsForIdentifier(key, tenantHint).users;
  // A password changed by another serverless instance is only in the database, so the
  // sign-in check reads the account rows from there and refreshes this instance's copy.
  if (persistence?.readUsersByEmail) {
    try {
      const fresh = (await persistence.readUsersByEmail(key)) || [];
      if (fresh.length) {
        candidates = fresh.filter((u) => !tenantHint || u.tenantId === tenantHint);
        for (const row of fresh) {
          const at = db.users.findIndex((u) => u.id === row.id);
          if (at >= 0) db.users[at] = { ...db.users[at], ...row };
        }
      }
    } catch { /* database unavailable: fall back to the working copy */ }
  }
  // A roll-number sign-in has no address to look up, so refresh by account id.
  if (persistence?.readUserByIdFresh) {
    for (const cand of candidates) {
      try {
        const freshRow = await persistence.readUserByIdFresh(cand.id);
        if (freshRow) Object.assign(cand, freshRow);
      } catch { /* keep the working copy */ }
    }
  }
  const user = candidates.find((u) => verifyPassword(password, u.passwordHash));

  // A college can hand one student a five-minute password when their own is stuck.
  // The row lives in the database, is burned on first use, and only opens the
  // set-a-new-password screen.
  let tempUser = null;
  let tempRow = null;
  let tempGone = false;
  if (!user) {
    for (const cand of candidates) {
      let rows = db.tempPasswords.filter((r) => r.userId === cand.id);
      if (persistence?.readTempPasswords) {
        try { const fresh = await persistence.readTempPasswords(cand.id); if (fresh && fresh.length) rows = fresh; } catch { /* keep the working copy */ }
      }
      const matches = rows.filter((r) => verifyPassword(password, r.passwordHash));
      const hit = matches.find((r) => !r.usedAt && Number(r.expiresAt) > Date.now());
      if (hit) { tempUser = cand; tempRow = hit; break; }
      // A password that is real but dead gets its own answer, not "wrong password".
      if (matches.length) tempGone = true;
    }
  }
  if (tempUser && tempRow) {
    const usedAt = Date.now();
    const memoryRow = db.tempPasswords.find((r) => r.id === tempRow.id);
    if (memoryRow) memoryRow.usedAt = usedAt;
    if (persistence?.markTempPasswordUsed) { try { await persistence.markTempPasswordUsed(tempRow.id, usedAt); } catch { /* the row is still burned locally */ } }
    const memoryUser = db.users.find((u) => u.id === tempUser.id);
    if (memoryUser) memoryUser.mustSetPassword = true;
    tempUser.mustSetPassword = true;
    if (persistence?.setPasswordGate) { try { await persistence.setPasswordGate(tempUser.id, true); } catch { /* the session still carries the gate */ } }
    db.loginAttempts.delete(key);
    const tempToken = createSession(tempUser.id);
    res.cookie(COOKIE, tempToken, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
    audit({ tenantId: tempUser.tenantId, actorUserId: tempUser.id, action: 'auth.temp_password_used', entityType: 'user', entityId: tempUser.id, metadata: { tempPasswordId: tempRow.id } });
    const tempTenant = tempUser.tenantId ? findTenant(tempUser.tenantId) : null;
    return res.json({
      token: tempToken, user: publicUser(tempUser), tenant: tempTenant ? publicTenant(tempTenant) : null,
      subscription: tempTenant ? planOf(tempTenant.id) : null, mustSetPassword: true,
    });
  }

  if (!user && tempGone) {
    return res.status(401).json({
      error: 'That temporary password has expired or was already used. Ask your college for a new one.',
      code: 'TEMP_PASSWORD_GONE',
    });
  }
  if (!user) {
    const count = (attempt?.count || 0) + 1;
    db.loginAttempts.set(key, { count, lockedUntil: count >= 5 ? Date.now() + 5 * 60 * 1000 : 0 });
    return res.status(401).json({ error: 'Those details do not match an account' });
  }
  if (user.status !== 'active') return res.status(403).json({ error: 'Account is not active' });
  // A college account is created before its code is confirmed, and is not usable
  // until then. The page uses this code to show the six-digit step.
  if (user.emailVerified === false) {
    return res.status(403).json({
      error: `Confirm the six-digit code we emailed to ${user.email} before signing in. You can ask for a new code on the sign-in page.`,
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
    });
  }
  const tenant = user.tenantId ? findTenant(user.tenantId) : null;
  if (tenant && tenant.status === 'suspended') return res.status(403).json({ error: `${tenant.name} is suspended. Contact the platform administrator.` });
  // A mentor exists as a user the moment they sign up, but cannot sign in until
  // the platform administrator approves the profile.
  if (user.role === 'mentor') {
    const profile = findMentorByUser(user.id);
    if (!profile || profile.status !== 'active') {
      const declined = profile && profile.status === 'rejected';
      return res.status(403).json({
        error: declined
          ? `Your mentor application was declined${profile.reason ? `: ${profile.reason}` : '.'}`
          : 'Your mentor account is still under review. You can sign in once the platform administrator approves it.',
        code: 'MENTOR_NOT_APPROVED',
      });
    }
  }
  db.loginAttempts.delete(key);
  const token = createSession(user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
  audit({ tenantId: user.tenantId, actorUserId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, metadata: { role: user.role } });
  res.json({ token, user: publicUser(user), tenant: tenant ? publicTenant(tenant) : null, subscription: tenant ? planOf(tenant.id) : null });
});


// ---------------------------------------------------------------- assistant
api.post('/assistant/ask', authenticate, (req, res) => {
  const question = String(req.body?.question || '').slice(0, 300);
  res.json(answerQuestion(question, { user: req.user, tenantId: req.tenantId }));
});

// ------------------------------------------------------- email preferences
// Which notifications reach this person by mail. The bell in the app is not
// affected: it keeps every notification whatever is set here. One-time codes and
// password reset links are not notifications and never obey these switches.
api.get('/me/email-preferences', authenticate, async (req, res) => {
  let user = req.user;
  // Read the row back from the database, so a switch flipped on another instance
  // is what this page shows.
  if (persistence?.readUserByIdFresh) {
    try { user = (await persistence.readUserByIdFresh(req.user.id)) || user; } catch { /* keep the working copy */ }
  }
  res.json({
    preferences: normalizeEmailPrefs(user.emailPrefs),
    defaults: DEFAULT_EMAIL_PREFS,
    labels: EMAIL_PREF_LABELS,
    editable: EMAIL_PREF_GROUPS,
  });
});

api.patch('/me/email-preferences', authenticate, async (req, res) => {
  const current = normalizeEmailPrefs(req.user.emailPrefs);
  const next = { ...current };
  for (const key of EMAIL_PREF_KEYS) {
    if (typeof req.body?.[key] === 'boolean') next[key] = req.body[key];
  }
  req.user.emailPrefs = next;
  const row = db.users.find((u) => u.id === req.user.id);
  if (row) row.emailPrefs = next;
  // A switch is a decision: write it straight to the database so every instance
  // and every reload answers with the same choice.
  if (persistence?.setUserEmailPrefs) {
    try { await persistence.setUserEmailPrefs(req.user.id, next); } catch { /* the working copy is still updated */ }
  }
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'account.email_preferences', entityType: 'user', entityId: req.user.id, metadata: { ...next } });
  res.json({ preferences: next, message: 'Saved. This is what mail will follow from now on.' });
});

// ---------------------------------------------------------------- notifications
// Every notification is fired without awaiting it: a dead SMTP server must never
// stop a stage change, an offer or a badge decision from being saved.
const contactOf = (application) => {
  const student = findStudent(application?.studentId);
  const user = student ? findUser(student.userId) : null;
  return { student, user };
};

const driveLine = (application) => {
  const drive = findDrive(application.driveId);
  const company = drive ? findCompany(drive.companyId) : null;
  return `${drive?.roleTitle || 'the drive'} at ${company?.name || 'the company'}`;
};

function mailStudent(application, subject, body, event, category = null) {
  const { user } = contactOf(application);
  if (!user) return;
  sendEmail({ to: user.email, subject, text: body, category, tenantId: application.tenantId, actorUserId: null, event }).catch(() => {});
}

/** Mails one user by id. Every notification in this file goes through a helper like this. */
function mailUser(userId, subject, body, event, tenantId = null, category = null) {
  const user = userId ? findUser(userId) : null;
  if (!user || !user.email) return;
  sendEmail({ to: user.email, subject, text: body, category, tenantId: tenantId || user.tenantId, actorUserId: null, event }).catch(() => {});
}

/** A stored asset whose file is gone reads as no asset, so the page offers a fresh upload. */
function assetOnDisk(asset) {
  if (!asset) return null;
  if (asset.provider === 'local' && !localResumePath(asset)) return null;
  return asset;
}

/** One row in the bell menu for one user. Mail is separate: this is the in-app copy. */
/** Writes one announcement into every recipient's bell and says how many got it. */
function announceTo(row, users) {
  let reached = 0;
  for (const user of users) {
    if (!user || user.status !== 'active') continue;
    notifyUser(user.id, {
      title: `Announcement: ${row.title}`,
      body: row.message,
      kind: 'announcement',
      link: '',
      tenantId: row.tenantId || user.tenantId || null,
    });
    reached += 1;
  }
  return reached;
}

/**
 * Starts the six-digit check on a self-signup account.
 *
 * With SMTP configured the code is emailed and the account waits for it. With no mail
 * settings on this machine the account is usable straight away and the step is skipped,
 * exactly the way notifications fall back to the console: a missing mailbox must never
 * block a registration. `OTP_TEST_HOOK=1` in development returns the code to the page.
 */
async function startEmailVerification(user, { tenantId = null } = {}) {
  const code = issueOtp('register', user.email);
  const sent = await deliverOtp({ purpose: 'register', email: user.email, code, tenantId });
  if (sent.delivery === 'email' || sent.delivery === 'test-hook') {
    user.emailVerified = false;
    return { required: true, delivery: sent.delivery, devCode: sent.devCode || null, expiresInMinutes: sent.expiresInMinutes };
  }
  user.emailVerified = true;
  user.emailVerificationSkipped = sent.delivery;
  console.log(`[auth] no mail settings on this machine: email verification skipped for ${user.email}`);
  return { required: false, delivery: 'console', devCode: null, expiresInMinutes: sent.expiresInMinutes };
}

/**
 * One row per successful payment. Every receipt is printed from this row, so the amount on a
 * slip is the amount the store recorded when the money moved, never a number the page worked
 * out for itself. Razorpay replaces the simulated payment id and order id when its keys are in.
 */
function recordPayment({ userId, tenantId = null, kind, title, detail = '', amount, refId = '', providerPaymentId = '', orderId = '', method = 'simulated' }) {
  const payer = findUser(userId);
  const payment = {
    id: nextId('pay'),
    userId: userId || null,
    tenantId: tenantId || null,
    kind,
    title: String(title || '').slice(0, 160),
    detail: String(detail || '').slice(0, 200),
    amount: Math.max(0, Math.round(Number(amount) || 0)),
    currency: 'INR',
    status: 'paid',
    method,
    providerPaymentId: providerPaymentId || '',
    orderId: orderId || nextId('order'),
    refId: refId || '',
    payerName: payer?.name || '',
    payerEmail: payer?.email || '',
    createdAt: new Date().toISOString(),
  };
  db.payments.push(payment);
  audit({ tenantId: payment.tenantId, actorUserId: userId || null, action: 'payment.captured', entityType: 'payment', entityId: payment.id, metadata: { kind, amount: payment.amount, simulated: method === 'simulated' } });
  return payment;
}

/** Rupees in words, Indian grouping: the line every receipt carries under the figure. */
function amountInWords(value) {
  const n = Math.round(Number(value) || 0);
  if (!n) return 'Zero rupees only';
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const two = (x) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? '-' + ones[x % 10] : ''}`);
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${two(crore)} crore`);
  if (lakh) parts.push(`${two(lakh)} lakh`);
  if (thousand) parts.push(`${two(thousand)} thousand`);
  if (hundred) parts.push(`${ones[hundred]} hundred`);
  if (rest) parts.push(two(rest));
  const words = parts.join(' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} rupees only`;
}

/** The receipt the PDF is printed from: the payment row plus the names around it. */
function receiptOf(payment) {
  const tenant = payment.tenantId ? db.tenants.find((t) => t.id === payment.tenantId) : null;
  const paidAt = new Date(payment.createdAt);
  return {
    payment: { ...payment },
    platform: 'Campus Placement',
    college: tenant ? { name: tenant.name, logoUrl: tenant.logoUrl || '' } : null,
    payer: { name: payment.payerName || 'Account holder', email: payment.payerEmail || '' },
    amountInWords: amountInWords(payment.amount),
    paidAtLabel: paidAt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
    }) + ' IST',
    methodLabel: payment.method === 'razorpay' ? 'Razorpay' : 'Simulated payment (test mode)',
    footer: 'This is a computer generated receipt.',
  };
}

function notifyUser(userId, { title, body = '', kind = 'info', link = '', tenantId = null }) {
  if (!userId) return;
  db.notifications.push({
    id: nextId('ntf'), userId, tenantId: tenantId || null,
    title: String(title || '').slice(0, 160),
    body: String(body || '').slice(0, 400),
    kind, link, createdAt: new Date().toISOString(), readAt: null,
  });
}

/** Mails every placement officer of a college. */
function mailTenantTpos(tenantId, subject, body, event, category = null) {
  for (const tpo of db.users.filter((u) => u.tenantId === tenantId && u.role === 'tpo')) {
    if (!tpo.email) continue;
    sendEmail({ to: tpo.email, subject, text: body, category, tenantId, actorUserId: null, event }).catch(() => {});
  }
}

function notifyDrivePosted(drive, tenantId) {
  const tenant = findTenant(tenantId);
  const company = findCompany(drive.companyId);
  const line = `${drive.roleTitle} at ${company?.name || 'a company'}`;
  const link = `${appLink()}/student/drives`;
  const students = db.students.filter((s) => s.tenantId === tenantId).map((s) => findUser(s.userId)).filter(Boolean);
  for (const user of students) {
    const body = [
      `${tenant?.name || 'Your college'} has a new drive open: ${line}.`,
      '',
      `CTC: ${drive.ctc} LPA`,
      `Applications close: ${String(drive.deadline).slice(0, 10)}`,
      '',
      `Open the job board: ${link}`,
      '',
      'You are getting this because you opted in to placement at your college.',
    ].join('\n');
    sendEmail({ to: user.email, subject: `New drive: ${line}`, text: body, category: 'accountUpdates', tenantId, actorUserId: null, event: 'drive.posted.student' }).catch(() => {});
    notifyUser(user.id, { title: `New drive: ${line}`, body: `CTC ${drive.ctc} LPA. Applications close ${String(drive.deadline).slice(0, 10)}.`, kind: 'drive', link: '/student/drives', tenantId });
  }
  const tpos = db.users.filter((u) => u.tenantId === tenantId && u.role === 'tpo');
  for (const tpo of tpos) {
    const body = [
      `A new drive is open at ${tenant?.name || 'your college'}: ${line}.`,
      '',
      `CTC: ${drive.ctc} LPA`,
      `Applications close: ${String(drive.deadline).slice(0, 10)}`,
      '',
      `Open the drive: ${appLink()}/tpo/drives`,
    ].join('\n');
    sendEmail({ to: tpo.email, subject: `Drive posted: ${line}`, text: body, category: 'accountUpdates', tenantId, actorUserId: null, event: 'drive.posted.tpo' }).catch(() => {});
    notifyUser(tpo.id, { title: `Drive posted: ${line}`, body: `${company?.name || 'A company'} is hiring at ${tenant?.name || 'your college'}.`, kind: 'drive', link: '/tpo/drives', tenantId });
  }
}

function notifyStageChange(application, from, to) {
  const label = STAGE_LABELS[to] || to;
  const body = [
    `Your application for ${driveLine(application)} moved from ${STAGE_LABELS[from] || from} to ${label}.`,
    '',
    `Open the app: ${appUrl()}/student/applications`,
  ].join('\n');
  mailStudent(application, `Application update: ${label}`, body, 'application.stage_changed', 'applicationUpdates');
  notifyUser(contactOf(application).user?.id, { title: `Application update: ${label}`, body: `${driveLine(application)} moved to ${label}.`, kind: 'application', link: '/student/applications', tenantId: application.tenantId });
  if (to === 'offer_extended') {
    const ctc = application.offer?.ctc ? ` The offer is ${application.offer.ctc} LPA.` : '';
    mailStudent(application, `Offer extended: ${driveLine(application)}`, `An offer has been extended for ${driveLine(application)}.${ctc}\n\nRespond in the app: ${appUrl()}/student/applications`, 'offer.extended', 'offer');
  }
}

function notifyRoundScheduled(application, round) {
  const when = String(round.scheduledAt || '').replace('T', ' ');
  const body = [
    `An interview round has been scheduled for ${driveLine(application)}.`,
    `Stage: ${STAGE_LABELS[round.stageName] || round.stageName}`,
    `When: ${when}`,
    '',
    `Open the app: ${appUrl()}/student/applications`,
  ].join('\n');
  mailStudent(application, `Interview scheduled: ${driveLine(application)}`, body, 'round.scheduled', 'interview');
  notifyUser(contactOf(application).user?.id, { title: `Interview scheduled`, body: `${driveLine(application)}: ${STAGE_LABELS[round.stageName] || round.stageName} on ${when}.`, kind: 'interview', link: '/student/applications', tenantId: application.tenantId });
}

function notifyOfferResponse(application, accepted) {
  const { user: studentUser } = contactOf(application);
  const drive = findDrive(application.driveId);
  const recruiter = drive ? findUser(drive.createdBy) : null;
  if (!recruiter) return;
  const body = [
    `${studentUser?.name || 'A candidate'} has ${accepted ? 'accepted' : 'declined'} the offer for ${driveLine(application)}.`,
    '',
    `Open the app: ${appUrl()}/recruiter/pipeline`,
  ].join('\n');
  sendEmail({ to: recruiter.email, subject: `Offer ${accepted ? 'accepted' : 'declined'}: ${driveLine(application)}`, text: body, category: 'offer', tenantId: application.tenantId, event: accepted ? 'offer.accepted' : 'offer.declined' }).catch(() => {});
  notifyUser(recruiter.id, { title: `Offer ${accepted ? 'accepted' : 'declined'}`, body: `${studentUser?.name || 'A candidate'} ${accepted ? 'accepted' : 'declined'} the offer for ${driveLine(application)}.`, kind: 'offer', link: '/recruiter/pipeline', tenantId: application.tenantId });
}

function notifyBadge(row, status) {
  const student = findStudent(row.studentId);
  const user = student ? findUser(student.userId) : null;
  const skill = findSkill(row.skillId);
  if (!user) return;
  const body = [
    `Your ${skill?.name || 'skill'} badge was ${status}.`,
    row.note ? `Note: ${row.note}` : '',
    '',
    `Open the app: ${appUrl()}/student/skills`,
  ].filter(Boolean).join('\n');
  sendEmail({ to: user.email, subject: `Badge ${status}: ${skill?.name || 'skill'}`, text: body, category: 'accountUpdates', tenantId: row.tenantId, event: `skill.${status}` }).catch(() => {});
}

// ---------------------------------------------------------------- temporary passwords
// A student who cannot get in calls the placement cell. The college generates a password
// that works once, for five minutes, and only opens the "set a new password" screen.
const TEMP_PASSWORD_TTL_MS = 5 * 60 * 1000;
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function tempPasswordText() {
  const bytes = randomBytes(12);
  const body = Array.from(bytes, (b) => TEMP_ALPHABET[b % TEMP_ALPHABET.length]).join('');
  return `${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

api.post('/students/:id/temp-password', authenticate, requireRole('tpo', 'super_admin'), async (req, res) => {
  const student = findStudent(req.params.id);
  if (!student) return res.status(404).json({ error: 'No such student' });
  if (req.user.role === 'tpo' && student.tenantId !== req.tenantId) return res.status(403).json({ error: 'That student is at another college' });
  const user = findUser(student.userId);
  if (!user) return res.status(404).json({ error: 'That student has no login' });
  const password = tempPasswordText();
  const now = Date.now();
  // One live temporary password per account: asking again replaces the last one.
  for (const row of db.tempPasswords) if (row.userId === user.id && !row.usedAt) row.usedAt = now;
  const row = {
    id: nextId('tp'), userId: user.id, studentId: student.id, tenantId: student.tenantId,
    passwordHash: hashPassword(password), createdAt: now, expiresAt: now + TEMP_PASSWORD_TTL_MS,
    usedAt: null, createdBy: req.user.id, createdByName: req.user.name,
  };
  db.tempPasswords.push(row);
  audit({ tenantId: student.tenantId, actorUserId: req.user.id, action: 'student.temp_password', entityType: 'student', entityId: student.id, metadata: { expiresInSeconds: 300 } });
  // A security alert, not a notification: the password itself is never emailed.
  mailUser(user.id, 'A temporary password was issued for your account', [
    `${req.user.name || 'Your placement cell'} issued a temporary password for your Campus Placement account.`,
    '',
    'Sign in with it and set your own password straight away. It works once and dies in five minutes.',
    '',
    `Sign in: ${appUrl()}/login`,
  ].join('\n'), 'auth.temp_password_issued', student.tenantId, 'securityAlerts');
  res.status(201).json({
    id: row.id, password, expiresAt: new Date(row.expiresAt).toISOString(), expiresInSeconds: 300,
    studentName: user.name, studentEmail: user.email,
    note: 'This password works once and dies in five minutes. The student must set a new password straight after signing in.',
  });
});

/** The one thing a temporary password is allowed to reach. */
api.post('/auth/set-password', authenticate, async (req, res) => {
  const password = String(req.body?.password ?? '');
  if (password.length < 6) return res.status(422).json({ error: 'Password needs at least 6 characters' });
  const hash = hashPassword(password);
  const user = req.user;
  user.passwordHash = hash;
  user.mustSetPassword = false;
  for (const row of db.tempPasswords) if (row.userId === user.id && !row.usedAt) row.usedAt = Date.now();
  if (persistence?.setUserPassword) { try { await persistence.setUserPassword(user.id, hash); } catch { /* the working copy is still updated */ } }
  if (persistence?.setPasswordGate) { try { await persistence.setPasswordGate(user.id, false); } catch { /* the working copy is still updated */ } }
  audit({ tenantId: user.tenantId, actorUserId: user.id, action: 'auth.password_set', entityType: 'user', entityId: user.id, metadata: { from: 'temp_password' } });
  mailUser(user.id, 'Your Campus Placement password was changed', [
    'The password on your Campus Placement account was just changed.',
    '',
    `If it was you, nothing else is needed. If it was not, reset it now: ${appUrl()}/reset-password`,
  ].join('\n'), 'auth.password_changed', user.tenantId, 'securityAlerts');
  res.json({ ok: true, message: 'Password set. Use it the next time you sign in.', user: publicUser(user) });
});

// ---------------------------------------------------------------- password reset
const RESET_TTL_MS = 30 * 60 * 1000;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const appLink = () => appUrl();

function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const entry = db.resetRate.get(key);
  if (!entry || entry.until < now) {
    db.resetRate.set(key, { count: 1, until: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

function issueReset(user, { sendMail = true } = {}) {
  const token = randomBytes(32).toString('hex');
  db.passwordResets.set(sha256(token), { userId: user.id, tenantId: user.tenantId, expiresAt: Date.now() + RESET_TTL_MS, usedAt: null });
  const link = `${appLink()}/reset-password?token=${token}`;
  const body = [
    `Someone asked to reset the password for ${user.email}.`,
    '',
    'If it was you, open this link within 30 minutes:',
    link,
    '',
    'The link works once. If you did not ask for this, ignore this message.',
  ].join('\n');
  if (sendMail) sendEmail({ to: user.email, subject: 'Reset your Campus Placement password', text: body, tenantId: user.tenantId, event: 'auth.reset_requested' }).catch(() => {});
  return token;
}

// Always the same answer, whether or not the address exists: this endpoint must
// not be usable to discover accounts. Rate limited per address and per IP.
api.post('/auth/forgot-password', (req, res) => {
  const raw = String(req.body?.identifier ?? req.body?.email ?? '').trim();
  const tenantId = req.body?.tenantId ? String(req.body.tenantId) : null;
  if (!raw) return res.status(400).json({ error: 'Enter your email or roll number' });
  const found = accountsForIdentifier(raw, tenantId);
  // An account the college enrolled without an email cannot receive a link. Say that
  // plainly rather than promising a mail that can never arrive.
  if (found.users.length && !found.email) {
    audit({ tenantId: found.users[0].tenantId || null, actorUserId: null, action: 'auth.reset_blocked_no_email', entityType: 'user', entityId: found.users[0].id, metadata: { identifier: raw } });
    return res.status(422).json({ error: NO_EMAIL_MESSAGE, code: 'NO_EMAIL' });
  }
  const email = found.email || raw.toLowerCase();
  const reply = {
    ok: true,
    message: 'If that address is registered, a reset link has been sent.',
    // Told plainly so the page never pretends a mail went out when it did not.
    delivery: smtpConfigured() ? 'email' : 'console',
  };
  if (rateLimited(`email:${email}`, 3, 15 * 60 * 1000)) return res.json(reply);
  if (rateLimited(`ip:${req.ip}`, 10, 15 * 60 * 1000)) return res.json(reply);
  const matches = db.users.filter((u) => (u.email || '').toLowerCase() === email && (!tenantId || u.tenantId === tenantId));
  for (const user of matches) issueReset(user);
  audit({ tenantId: matches[0]?.tenantId || null, actorUserId: null, action: 'auth.reset_requested', entityType: 'user', entityId: matches[0]?.id || null, metadata: { accounts: matches.length } });
  res.json(reply);
});

api.get('/auth/reset-password', (req, res) => {
  const token = String(req.query.token || '');
  const record = token ? db.passwordResets.get(sha256(token)) : null;
  const valid = Boolean(record && !record.usedAt && record.expiresAt > Date.now());
  const user = valid ? findUser(record.userId) : null;
  res.json({ valid, email: user ? user.email : null });
});

api.post('/auth/reset-password', async (req, res) => {
  const token = String(req.body?.token || '');
  const password = String(req.body?.password ?? '');
  if (!token) return res.status(400).json({ error: 'The reset link is missing its token' });
  if (password.length < 6) return res.status(422).json({ error: 'Password needs at least 6 characters' });
  const key = sha256(token);
  const record = db.passwordResets.get(key);
  if (!record || record.usedAt || record.expiresAt <= Date.now()) {
    return res.status(410).json({ error: 'This reset link has expired or was already used. Ask for a new one.' });
  }
  let user = findUser(record.userId);
  // The row is read and written in the database, so a sign-in answered by another
  // instance sees the new password instead of its own cold-start copy.
  if (persistence?.readUserById) {
    try { user = (await persistence.readUserById(record.userId)) || user; } catch { /* keep the working copy */ }
  }
  if (!user) return res.status(410).json({ error: 'This reset link has expired or was already used. Ask for a new one.' });
  const passwordHash = hashPassword(password);
  user.passwordHash = passwordHash;
  if (persistence?.setUserPassword) {
    try { await persistence.setUserPassword(user.id, passwordHash); } catch { /* the working copy is still updated */ }
  }
  record.usedAt = Date.now();
  // One reset invalidates every other outstanding link for this account.
  for (const [hash, entry] of db.passwordResets) if (entry.userId === user.id && hash !== key) entry.usedAt = Date.now();
  // And every session: a password change signs the account out everywhere.
  for (const [sessionToken, session] of db.sessions) if (session.userId === user.id) db.sessions.delete(sessionToken);
  audit({ tenantId: user.tenantId, actorUserId: user.id, action: 'auth.password_reset', entityType: 'user', entityId: user.id, metadata: { sessionsRevoked: true } });
  mailUser(user.id, 'Your Campus Placement password was changed', [
    'The password on your Campus Placement account was just changed, and every other session was signed out.',
    '',
    `If it was not you, reset it again now: ${appUrl()}/reset-password`,
  ].join('\n'), 'auth.password_changed', user.tenantId, 'securityAlerts');
  res.json({ ok: true, message: 'Password updated. Sign in with the new password.' });
});

// ---------------------------------------------------------------- email one-time codes
// Verifying a college's contact address at registration, resetting a password, and
// a sign-in code for a college or recruiter account. The four demo logins never ask
// for one: /auth/demo is untouched, and these routes only run when a page calls them.
const emailLike = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || '').trim());

api.post('/auth/otp/request', async (req, res) => {
  const raw = String(req.body?.identifier ?? req.body?.email ?? '').trim();
  const purpose = String(req.body?.purpose || '');
  if (!OTP_PURPOSES.includes(purpose)) return res.status(422).json({ error: 'Unknown code purpose' });
  const found = accountsForIdentifier(raw);
  // A student the college enrolled without an email has no address for a code to reach.
  // No send is attempted, and the page is told why instead of showing a false success.
  if (purpose !== 'register' && found.users.length && !found.email) {
    auditOtp(purpose, raw, 'blocked_no_email', found.users[0].tenantId || null);
    return res.status(422).json({ error: NO_EMAIL_MESSAGE, code: 'NO_EMAIL' });
  }
  const email = found.email || raw.toLowerCase();
  if (!emailLike(email)) return res.status(422).json({ error: 'Enter a valid email address' });
  if (rateLimited(`otp:${purpose}:${email}`, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many codes asked for. Try again in a few minutes.' });
  }
  const accounts = found.users.length ? found.users : db.users.filter((u) => (u.email || '').toLowerCase() === email);
  // Reset and login codes only exist for a real account, but the answer never says
  // whether the address is registered.
  if (purpose !== 'register' && !accounts.length) {
    return res.json({ ok: true, delivery: smtpConfigured() ? 'email' : 'unconfigured', message: 'If that address has an account, a code is on its way.' });
  }
  const code = issueOtp(purpose, email);
  const out = await deliverOtp({ purpose, email, code, tenantId: accounts[0]?.tenantId || null });
  if (out.delivery === 'unconfigured') {
    return res.status(503).json({
      error: 'This server cannot send email yet: no SMTP settings are configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM (server/.env locally, Environment Variables on Vercel - README section 13) and try again.',
      code: 'EMAIL_NOT_CONFIGURED',
    });
  }
  if (out.delivery === 'failed') {
    return res.status(502).json({ error: 'The mail server did not accept the message. Check the SMTP settings and try again.', code: 'EMAIL_SEND_FAILED' });
  }
  auditOtp(purpose, email, 'requested', accounts[0]?.tenantId || null);
  res.json({
    ok: true,
    email,
    delivery: out.delivery,
    expiresInMinutes: out.expiresInMinutes,
    message: 'A code is on its way. It works once and expires in 10 minutes.',
    ...(out.devCode ? { devCode: out.devCode, testHook: true } : {}),
  });
});

api.post('/auth/otp/verify', (req, res) => {
  const raw = String(req.body?.identifier ?? req.body?.email ?? '').trim();
  const purpose = String(req.body?.purpose || '');
  const code = String(req.body?.code || '').trim();
  if (!OTP_PURPOSES.includes(purpose)) return res.status(422).json({ error: 'Unknown code purpose' });
  const found = accountsForIdentifier(raw);
  const email = found.email || raw.toLowerCase();
  if (!emailLike(email) || !code) return res.status(422).json({ error: 'The address and the code are both required' });
  const accounts = found.users.length ? found.users : db.users.filter((u) => (u.email || '').toLowerCase() === email);
  if (!consumeOtp(purpose, email, code)) {
    auditOtp(purpose, email, 'failed', accounts[0]?.tenantId || null);
    return res.status(401).json({ error: 'That code is wrong or has expired. Ask for a new one.' });
  }
  auditOtp(purpose, email, 'verified', accounts[0]?.tenantId || null);

  if (purpose === 'reset') {
    const user = accounts[0];
    if (!user) return res.status(404).json({ error: 'No account uses that address' });
    // The code was the proof, so no second link mail goes out.
    return res.json({ ok: true, resetToken: issueReset(user, { sendMail: false }) });
  }

  if (purpose === 'login') {
    const user = accounts.find((u) => u.role === 'tpo' || u.role === 'recruiter');
    if (!user) return res.status(404).json({ error: 'Sign-in codes are only used by college and recruiter accounts. Use your password.' });
    if (user.status !== 'active') return res.status(403).json({ error: 'Account is not active' });
    const tenant = user.tenantId ? findTenant(user.tenantId) : null;
    if (tenant && tenant.status === 'suspended') return res.status(403).json({ error: `${tenant.name} is suspended. Contact the platform administrator.` });
    const token = createSession(user.id);
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
    audit({ tenantId: user.tenantId, actorUserId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, metadata: { role: user.role, method: 'otp' } });
    return res.json({ token, user: publicUser(user), tenant: tenant ? publicTenant(tenant) : null, subscription: tenant ? planOf(tenant.id) : null });
  }

  // Registration: the account becomes usable now, and the page gets the session it
  // would have had at sign-up.
  const user = accounts[0];
  if (!user) return res.status(404).json({ error: 'No account uses that address' });
  user.emailVerified = true;
  const tenant = user.tenantId ? findTenant(user.tenantId) : null;
  if (tenant && tenant.status === 'suspended') return res.status(403).json({ error: `${tenant.name} is suspended. Contact the platform administrator.` });
  const token = createSession(user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
  audit({ tenantId: user.tenantId, actorUserId: user.id, action: 'auth.email_verified', entityType: 'user', entityId: user.id });
  return res.json({ ok: true, verified: true, token, user: publicUser(user), tenant: tenant ? publicTenant(tenant) : null, subscription: tenant ? planOf(tenant.id) : null });
});

api.post('/auth/demo', (req, res) => {
  const { role, tenantId } = req.body || {};
  const college = tenantId || 't-tapi';
  let user = null;
  if (role === 'super_admin') user = db.users.find((u) => u.email === 'admin@platform.edu');
  else if (role === 'recruiter') user = db.users.find((u) => u.email === 'hr@nexa.example.com');
  else if (role === 'tpo') user = db.users.find((u) => u.role === 'tpo' && u.tenantId === college) || db.users.find((u) => u.role === 'tpo');
  else if (role === 'student') user = db.users.find((u) => u.role === 'student' && u.tenantId === college);
  else if (role === 'mentor') user = db.users.find((u) => u.role === 'mentor' && findMentorByUser(u.id)?.status === 'active');
  if (!user) return res.status(404).json({ error: 'Demo account is not available for that college' });
  const tenant = user.tenantId ? findTenant(user.tenantId) : null;
  if (tenant && tenant.status === 'suspended') return res.status(403).json({ error: `${tenant.name} is suspended` });
  const token = createSession(user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
  audit({ tenantId: user.tenantId, actorUserId: user.id, action: 'auth.demo_login', entityType: 'user', entityId: user.id, metadata: { role } });
  res.json({ token, user: publicUser(user), tenant: tenant ? publicTenant(tenant) : null, subscription: tenant ? planOf(tenant.id) : null });
});

api.get('/auth/me', authenticate, (req, res) => {
  res.json({
    user: publicUser(req.user),
    // settings carries the raw branding, so the logo href is merged back in here:
    // the client reads the mark from settings.branding first.
    tenant: req.tenant ? {
      ...publicTenant(req.tenant),
      settings: { ...req.tenant.settings, branding: { ...req.tenant.settings.branding, logoUrl: logoHref(req.tenant) } },
    } : null,
    subscription: req.tenantId ? planOf(req.tenantId) : null,
  });
});

api.post('/auth/logout', authenticate, (req, res) => {
  destroySession(tokenOf(req));
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

// The signed-in user's own account, the same for every role: a name they can change,
// an email that is the sign-in identity and stays fixed, and a password change that
// signs out every other device.
api.patch('/auth/profile', authenticate, (req, res) => {
  const body = req.body || {};
  const name = String(body.name === undefined ? req.user.name : body.name).trim();
  if (name.length < 2 || name.length > 60) return res.status(422).json({ error: 'Name must be 2 to 60 characters.' });
  const before = req.user.name;
  if (name !== before) {
    req.user.name = name;
    // A mentor's card carries the name too, so the public listing follows the account.
    const mentor = req.user.role === 'mentor' ? findMentorByUser(req.user.id) : null;
    if (mentor) mentor.name = name;
    audit({
      tenantId: req.user.tenantId, actorUserId: req.user.id, action: 'auth.profile_updated',
      entityType: 'user', entityId: req.user.id, metadata: { before, after: name },
    });
  }
  res.json({ user: publicUser(req.user) });
});

api.patch('/auth/password', authenticate, (req, res) => {
  const currentPassword = String(req.body?.currentPassword ?? '');
  const newPassword = String(req.body?.newPassword ?? '');
  if (!currentPassword) return res.status(400).json({ error: 'Enter your current password.' });
  if (!verifyPassword(currentPassword, req.user.passwordHash)) {
    return res.status(400).json({ error: 'That is not your current password.' });
  }
  if (newPassword.length < 8) return res.status(422).json({ error: 'New password needs at least 8 characters.' });
  if (newPassword === currentPassword) {
    return res.status(422).json({ error: 'The new password is the same as the current one. Pick a different one.' });
  }
  req.user.passwordHash = hashPassword(newPassword);
  // Every other session for this account signs out; the tab that made the change stays in.
  const keep = tokenOf(req);
  let revoked = 0;
  for (const [token, session] of db.sessions) {
    if (session.userId === req.user.id && token !== keep) { db.sessions.delete(token); revoked++; }
  }
  audit({
    tenantId: req.user.tenantId, actorUserId: req.user.id, action: 'auth.password_changed',
    entityType: 'user', entityId: req.user.id, metadata: { sessionsRevoked: revoked },
  });
  res.json({ ok: true, message: revoked ? `Password changed. ${revoked} other ${revoked === 1 ? 'session was' : 'sessions were'} signed out.` : 'Password changed.', sessionsRevoked: revoked });
});

// ---------------------------------------------------------------- public registration
const clean = (value) => String(value ?? '').trim();
const emailOk = (value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
const slugOf = (code) => clean(code).toLowerCase().replace(/[^a-z0-9]/g, '');
// A bare name, or a name ending in "@", becomes name@gmail.com.
const completeEmail = (value) => {
  const trimmed = clean(value);
  if (!trimmed) return '';
  if (!trimmed.includes('@')) return `${trimmed}@gmail.com`;
  if (trimmed.endsWith('@')) return `${trimmed}gmail.com`;
  return trimmed;
};

api.post('/auth/register-college', async (req, res) => {
  const body = req.body || {};
  const name = clean(body.collegeName);
  const code = clean(body.code).toUpperCase();
  const contactEmail = completeEmail(body.contactEmail).toLowerCase();
  const password = String(body.password ?? '');
  const planId = clean(body.planId) || 'plan-free';
  const slug = slugOf(code);

  if (name.length < 3) return res.status(422).json({ error: 'College name needs at least 3 characters' });
  if (!/^[A-Z0-9]{2,8}$/.test(code)) return res.status(422).json({ error: 'Short code must be 2 to 8 letters or digits' });
  if (!emailOk(contactEmail)) return res.status(422).json({ error: 'Enter a valid contact email' });
  if (password.length < 6) return res.status(422).json({ error: 'Password needs at least 6 characters' });
  if (db.tenants.some((t) => t.domain === `${slug}.platform.edu` || slugOf(t.settings?.branding?.logoText) === slug)) {
    return res.status(409).json({ error: 'That college code is already registered' });
  }
  if (!findPlan(planId)) return res.status(422).json({ error: 'Unknown plan' });

  // An earlier attempt that never confirmed its code must not block this address
  // or hold a half-built college. Clear it before creating the real one.
  for (const stale of db.users.filter((u) => u.email.toLowerCase() === contactEmail && u.emailVerified === false)) {
    db.users = db.users.filter((u) => u.id !== stale.id);
    db.tenants = db.tenants.filter((t) => t.id !== stale.tenantId);
    db.subscriptions = db.subscriptions.filter((x) => x.tenantId !== stale.tenantId);
    db.students = db.students.filter((st) => st.tenantId !== stale.tenantId);
    audit({ tenantId: stale.tenantId, actorUserId: null, action: 'tenant.registration_abandoned', entityType: 'user', entityId: stale.id, metadata: { email: contactEmail } });
  }

  const now = new Date();
  const tenant = {
    id: nextId('t'), name, domain: `${slug}.platform.edu`, status: 'active', createdAt: now.toISOString(),
    settings: {
      maxOffersPerStudent: 1, allowDreamOfferUpgrade: true, defaultMinCgpa: 6, maxActiveBacklogs: 2, offerCtcFloor: 6,
      branding: { logoText: code, accent: '#4f46e5', tagline: 'Training & Placement' },
    },
  };
  db.tenants.push(tenant);
  const tpo = {
    id: nextId('u'), tenantId: tenant.id, role: 'tpo', email: contactEmail, name: `${name} Placement Cell`,
    passwordHash: hashPassword(password), status: 'active', createdAt: now.toISOString(),
    // Not usable until the address confirms the code we email it.
    emailVerified: false,
  };
  db.users.push(tpo);
  // Every self-registered college starts on the 30-day free trial; the plan it
  // picked is what the platform admin activates once the trial ends.
  const sub = {
    id: nextId('sub'), tenantId: tenant.id, planId: 'plan-free', startDate: now.toISOString(),
    endDate: new Date(now.getTime() + 30 * 86400000).toISOString(), status: 'trial', requestedPlanId: planId,
  };
  db.subscriptions.push(sub);
  audit({ tenantId: tenant.id, actorUserId: tpo.id, action: 'tenant.registered', entityType: 'tenant', entityId: tenant.id, metadata: { name, code, requestedPlan: planId } });

  // The code goes to the address on this form, never anywhere else.
  const otpCode = issueOtp('register', contactEmail);
  const sent = await deliverOtp({ purpose: 'register', email: contactEmail, code: otpCode, tenantId: tenant.id });
  const testHook = sent.delivery === 'test-hook';
  if (sent.delivery !== 'email' && !testHook) {
    // Nothing was sent, so nothing may be left behind: no account that can never be
    // verified, and no college holding the name or the code.
    db.users = db.users.filter((u) => u.id !== tpo.id);
    db.tenants = db.tenants.filter((t) => t.id !== tenant.id);
    db.subscriptions = db.subscriptions.filter((x) => x.id !== sub.id);
    audit({ tenantId: tenant.id, actorUserId: null, action: 'tenant.registration_rolled_back', entityType: 'tenant', entityId: tenant.id, metadata: { reason: sent.delivery } });
    return res.status(sent.delivery === 'failed' ? 502 : 503).json({
      error: sent.delivery === 'failed'
        ? 'The mail server did not accept the message, so the account was not created. Check the SMTP settings and try again.'
        : 'This computer is not set up to send email yet, so the account was not created. Add the mail settings to server/.env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM) and try again.',
      code: sent.delivery === 'failed' ? 'EMAIL_SEND_FAILED' : 'EMAIL_NOT_CONFIGURED',
    });
  }
  res.status(201).json({
    requiresVerification: true,
    email: contactEmail,
    delivery: sent.delivery,
    expiresInMinutes: sent.expiresInMinutes,
    message: testHook
      ? 'Local test code generated. Use the code shown to verify the college email.'
      : 'We emailed a six-digit code to finish setting up this college.',
    ...(sent.devCode ? { devCode: sent.devCode, testHook: true } : {}),
  });
});

api.post('/auth/register-student', async (req, res) => {
  const body = req.body || {};
  const tenantId = clean(body.tenantId);
  const name = clean(body.name);
  const rollNo = clean(body.rollNo).toUpperCase();
  const branch = clean(body.branch).toUpperCase();
  const gradYear = Number(body.gradYear);
  const cgpa = Number(body.cgpa);
  const backlogs = Number(body.backlogs || 0);
  const email = completeEmail(body.email).toLowerCase();
  const password = String(body.password ?? '');

  const tenant = findTenant(tenantId);
  if (!tenant) return res.status(422).json({ error: 'Pick the college you are studying at' });
  if (tenant.status !== 'active') return res.status(403).json({ error: `${tenant.name} is suspended` });
  if (name.length < 3) return res.status(422).json({ error: 'Enter your full name' });
  if (!/^[A-Z0-9-]{3,16}$/.test(rollNo)) return res.status(422).json({ error: 'Roll number must be 3 to 16 letters, digits or dashes' });
  if (!branch) return res.status(422).json({ error: 'Pick your branch' });
  if (!Number.isFinite(gradYear) || gradYear < 2020 || gradYear > 2035) return res.status(422).json({ error: 'Graduation year must be between 2020 and 2035' });
  if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) return res.status(422).json({ error: 'CGPA must be between 0 and 10' });
  if (!Number.isFinite(backlogs) || backlogs < 0 || backlogs > 20) return res.status(422).json({ error: 'Active backlogs must be between 0 and 20' });
  if (!emailOk(email)) return res.status(422).json({ error: 'Enter a valid email address' });
  if (password.length < 6) return res.status(422).json({ error: 'Password needs at least 6 characters' });
  if (db.users.some((u) => u.tenantId === tenantId && u.email.toLowerCase() === email)) {
    return res.status(409).json({ error: 'That email is already registered at this college' });
  }
  if (db.students.some((s) => s.tenantId === tenantId && s.rollNo.toUpperCase() === rollNo)) {
    return res.status(409).json({ error: 'That roll number is already registered at this college' });
  }
  const sub = db.subscriptions.find((s) => s.tenantId === tenantId && ['active', 'trial'].includes(s.status));
  const plan = sub ? findPlan(sub.planId) : null;
  const currentStudents = db.students.filter((s) => s.tenantId === tenantId).length;
  if (plan && currentStudents >= plan.maxStudents) {
    return res.status(402).json({ error: `${tenant.name} has reached its ${plan.maxStudents} student limit on the ${plan.name} plan` });
  }

  const now = new Date().toISOString();
  const user = { id: nextId('u'), tenantId, role: 'student', email, name, passwordHash: hashPassword(password), status: 'active', createdAt: now };
  db.users.push(user);
  const student = {
    id: nextId('s'), tenantId, userId: user.id, rollNo, branch, gradYear, cgpa, backlogs,
    phone: '', resumeUrl: '', headline: '', profileVerified: false,
    cgpaStatus: 'pending', cgpaSubmittedAt: now, marksheet: null, createdAt: now,
  };
  db.students.push(student);
  audit({ tenantId, actorUserId: user.id, action: 'student.registered', entityType: 'student', entityId: student.id, metadata: { rollNo, branch, gradYear } });

  const check = await startEmailVerification(user, { tenantId });
  if (check.required) {
    return res.status(201).json({
      requiresVerification: true, email, role: 'student',
      delivery: check.delivery, expiresInMinutes: check.expiresInMinutes,
      message: 'We emailed a six-digit code to finish setting up your account.',
      ...(check.devCode ? { devCode: check.devCode, testHook: true } : {}),
    });
  }

  const token = createSession(user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
  res.status(201).json({ token, user: publicUser(user), tenant: publicTenant(tenant), subscription: planOf(tenantId) });
});

// ---------------------------------------------------------------- recruiter signup and college approvals
// A recruiter is not tied to one college: each college they pick approves them
// separately, and a drive can only be posted at a college that has approved.
const linkOf = (userId, tenantId) => db.recruiterLinks.find((l) => l.userId === userId && l.tenantId === tenantId) || null;
const linkCard = (link) => {
  const tenant = findTenant(link.tenantId);
  const user = findUser(link.userId);
  const company = user?.companyId ? findCompany(user.companyId) : null;
  return {
    ...link,
    college: tenant ? { id: tenant.id, name: tenant.name, city: tenant.city || '' } : null,
    recruiter: user ? { id: user.id, name: user.name, email: user.email } : null,
    company: company ? { id: company.id, name: company.name, website: company.website, industry: company.industry } : null,
  };
};

// ---------------------------------------------------------------- public mentors
// What anyone may see without signing in: who mentors, what they charge and which
// slots are open. Nothing else travels: no email, no bookings, no payouts, and no
// student names. Booking and paying need a signed-in student.
const publicMentorCard = (mentor) => ({
  id: mentor.id,
  name: mentor.name,
  // A face is public here for the same reason a name is: a student picks a mentor by
  // who they are. The href is this API's path, never the stored asset.
  photoUrl: photoHref(findUser(mentor.userId)),
  expertise: mentor.expertise || [],
  ratePerSession: mentor.ratePerSession,
  rating: mentor.rating ?? null,
  ratingsCount: mentor.ratingsCount ?? 0,
  bio: mentor.bio || '',
  slots: (mentor.slots || [])
    .filter((slot) => !db.bookings.some((b) => b.slotId === slot.id && ['HELD', 'RELEASED'].includes(b.status)))
    .map((slot) => ({ id: slot.id, startsAt: slot.startsAt, minutes: slot.minutes }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
});

api.get('/public/mentors', (_req, res) => {
  settleDue();
  res.json({
    mentors: db.mentors.filter((m) => m.status === 'active').map(publicMentorCard).sort((a, b) => a.name.localeCompare(b.name)),
    commissionPct: COMMISSION_PCT,
    graceMinutes: GRACE_MINUTES,
    simulated: true,
  });
});

api.get('/public/mentors/:id', (req, res) => {
  settleDue();
  const mentor = findMentor(req.params.id);
  if (!mentor || mentor.status !== 'active') return res.status(404).json({ error: 'Mentor not found' });
  res.json({ mentor: publicMentorCard(mentor), commissionPct: COMMISSION_PCT, graceMinutes: GRACE_MINUTES, simulated: true });
});

api.get('/public/colleges', (_req, res) => {
  // The picker lists live colleges by name and city; a new recruiter does not know any code.
  const colleges = db.tenants
    .filter((t) => t.status === 'active')
    .map((t) => ({ id: t.id, name: t.name, city: t.city || '', logoText: t.settings?.branding?.logoText || '', logoUrl: logoHref(t) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json({ colleges });
});

api.post('/auth/register-recruiter', async (req, res) => {
  const body = req.body || {};
  const companyName = clean(body.companyName);
  const website = clean(body.website);
  const name = clean(body.name);
  const email = completeEmail(body.email).toLowerCase();
  const password = String(body.password ?? '');
  const tenantIds = [...new Set((Array.isArray(body.tenantIds) ? body.tenantIds : []).map((id) => clean(id)).filter(Boolean))];

  if (companyName.length < 2) return res.status(422).json({ error: 'Enter the company name' });
  if (website && !/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(website.replace(/^https?:\/\//, ''))) return res.status(422).json({ error: 'Enter a website like acme.com' });
  if (name.length < 3) return res.status(422).json({ error: 'Enter your full name' });
  if (!emailOk(email)) return res.status(422).json({ error: 'Enter a valid work email' });
  if (password.length < 6) return res.status(422).json({ error: 'Password needs at least 6 characters' });
  if (!tenantIds.length) return res.status(422).json({ error: 'Pick at least one college to hire from' });
  if (tenantIds.length > 10) return res.status(422).json({ error: 'Pick up to 10 colleges' });
  const colleges = tenantIds.map((id) => findTenant(id)).filter(Boolean);
  if (colleges.length !== tenantIds.length) return res.status(422).json({ error: 'One of those colleges no longer exists' });
  if (colleges.some((t) => t.status !== 'active')) return res.status(403).json({ error: 'One of those colleges is not taking new recruiters' });
  if (db.users.some((u) => u.email.toLowerCase() === email)) return res.status(409).json({ error: 'That email is already registered' });

  const now = new Date().toISOString();
  let company = db.companies.find((c) => c.website && website && c.website.toLowerCase() === website.toLowerCase());
  if (!company) {
    company = { id: nextId('c'), name: companyName, industry: body.industry || 'Other', website: website || '', verifiedStatus: 'pending' };
    db.companies.push(company);
  }
  const user = {
    id: nextId('u'), tenantId: null, role: 'recruiter', email, name,
    passwordHash: hashPassword(password), status: 'active', companyId: company.id, createdAt: now,
  };
  db.users.push(user);
  for (const tenant of colleges) {
    db.recruiterLinks.push({
      id: nextId('rl'), userId: user.id, tenantId: tenant.id, status: 'pending',
      reason: '', requestedAt: now, decidedAt: null, decidedBy: null,
    });
    audit({ tenantId: tenant.id, actorUserId: user.id, action: 'recruiter.requested', entityType: 'recruiter_link', entityId: user.id, metadata: { company: company.name, recruiter: name } });
    mailTenantTpos(tenant.id, `New recruiter request: ${company.name}`, [
      `${name || 'A recruiter'} from ${company.name} signed up and asked to hire at ${tenant.name}.`,
      '', `Approve or decline it: ${appLink()}/tpo/recruiters`,
    ].join('\n'), 'recruiter.requested.tpo', 'accountUpdates');
  }
  const check = await startEmailVerification(user, { tenantId: null });
  if (check.required) {
    return res.status(201).json({
      requiresVerification: true, email, role: 'recruiter',
      delivery: check.delivery, expiresInMinutes: check.expiresInMinutes,
      message: 'We emailed a six-digit code to finish setting up your account.',
      ...(check.devCode ? { devCode: check.devCode, testHook: true } : {}),
    });
  }
  const token = createSession(user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 });
  res.status(201).json({ token, user: publicUser(user), colleges: db.recruiterLinks.filter((l) => l.userId === user.id).map(linkCard) });
});

// ---------------------------------------------------------------- mentor signup
// A mentor signs up like a recruiter does: the account is created at once, but the
// profile starts pending and the platform administrator approves it. A pending
// mentor cannot sign in, and students never see one (the public list reads active).
api.post('/auth/register-mentor', async (req, res) => {
  const body = req.body || {};
  const name = clean(body.name);
  const email = completeEmail(body.email).toLowerCase();
  const password = String(body.password ?? '');
  const rawExpertise = Array.isArray(body.expertise) ? body.expertise : String(body.expertise || '').split(',');
  const expertise = [...new Set(rawExpertise.map((s) => clean(s)).filter(Boolean))].slice(0, 6);
  const rate = Math.round(Number(body.ratePerSession ?? body.rate));
  const bio = clean(body.bio);

  if (name.length < 3) return res.status(422).json({ error: 'Enter your full name' });
  if (!emailOk(email)) return res.status(422).json({ error: 'Enter a valid email' });
  if (password.length < 6) return res.status(422).json({ error: 'Password needs at least 6 characters' });
  if (!expertise.length) return res.status(422).json({ error: 'Add at least one subject you can mentor in' });
  if (expertise.length > 6) return res.status(422).json({ error: 'Pick up to six subjects' });
  if (!Number.isFinite(rate) || rate < 200 || rate > 20000) return res.status(422).json({ error: 'Set a session fee between ₹200 and ₹20,000' });
  if (bio.length < 20) return res.status(422).json({ error: 'Write a line or two about what you teach (at least 20 characters)' });
  if (bio.length > 600) return res.status(422).json({ error: 'Keep the bio under 600 characters' });
  if (db.users.some((u) => u.email.toLowerCase() === email)) return res.status(409).json({ error: 'That email is already registered' });

  const now = new Date().toISOString();
  const user = { id: nextId('u'), tenantId: null, role: 'mentor', email, name, passwordHash: hashPassword(password), status: 'active', createdAt: now };
  db.users.push(user);
  const mentor = {
    id: nextId('men'), userId: user.id, name, email, expertise, ratePerSession: rate, bio,
    payoutBalance: 0, status: 'pending', reason: '', createdAt: now, decidedAt: null, decidedBy: null, slots: [],
  };
  db.mentors.push(mentor);
  audit({ tenantId: null, actorUserId: user.id, action: 'mentor.requested', entityType: 'mentor', entityId: mentor.id, metadata: { name, expertise, rate } });
  const check = await startEmailVerification(user, { tenantId: null });
  if (check.required) {
    return res.status(201).json({
      requiresVerification: true, email, role: 'mentor',
      delivery: check.delivery, expiresInMinutes: check.expiresInMinutes,
      message: 'We emailed a six-digit code to confirm your address. After that the platform administrator reviews the profile.',
      ...(check.devCode ? { devCode: check.devCode, testHook: true } : {}),
    });
  }
  res.status(201).json({
    mentor: { id: mentor.id, name: mentor.name, email: mentor.email, expertise: mentor.expertise, ratePerSession: mentor.ratePerSession, status: mentor.status },
    message: 'Your mentor account is under review. The platform administrator approves new mentors; you can sign in once it is approved.',
  });
});

api.get('/recruiter/colleges', authenticate, requireRole('recruiter'), (req, res) => {
  const rows = db.recruiterLinks.filter((l) => l.userId === req.user.id).map(linkCard);
  res.json({ colleges: rows });
});

// A recruiter can ask a college that is not on the list yet.
api.post('/recruiter/colleges', authenticate, requireRole('recruiter'), (req, res) => {
  const tenantIds = [...new Set((Array.isArray(req.body?.tenantIds) ? req.body.tenantIds : []).map((id) => clean(id)).filter(Boolean))];
  if (!tenantIds.length) return res.status(422).json({ error: 'Pick at least one college' });
  const added = [];
  for (const tenantId of tenantIds) {
    const tenant = findTenant(tenantId);
    if (!tenant || tenant.status !== 'active') continue;
    if (linkOf(req.user.id, tenantId)) continue;
    const row = { id: nextId('rl'), userId: req.user.id, tenantId, status: 'pending', reason: '', requestedAt: new Date().toISOString(), decidedAt: null, decidedBy: null };
    db.recruiterLinks.push(row);
    audit({ tenantId, actorUserId: req.user.id, action: 'recruiter.requested', entityType: 'recruiter_link', entityId: req.user.id, metadata: { company: findCompany(req.user.companyId)?.name } });
    mailTenantTpos(tenantId, `New recruiter request: ${findCompany(req.user.companyId)?.name || 'a company'}`, [
      `${req.user.name || 'A recruiter'} from ${findCompany(req.user.companyId)?.name || 'a company'} asked to hire at ${tenant.name}.`,
      '', `Approve or decline it: ${appLink()}/tpo/recruiters`,
    ].join('\n'), 'recruiter.requested.tpo', 'accountUpdates');
    for (const tpo of db.users.filter((u) => u.tenantId === tenantId && u.role === 'tpo')) {
      notifyUser(tpo.id, { title: `New recruiter request: ${findCompany(req.user.companyId)?.name || 'a company'}`, body: `${req.user.name || 'A recruiter'} asked to hire at ${tenant.name}.`, kind: 'recruiter', link: '/tpo/recruiters', tenantId });
    }
    added.push(linkCard(row));
  }
  if (!added.length) return res.status(409).json({ error: 'You already asked those colleges' });
  res.status(201).json({ colleges: added });
});

api.get('/tpo/recruiters', authenticate, requireRole('tpo'), (req, res) => {
  const rows = db.recruiterLinks.filter((l) => l.tenantId === req.tenantId).map(linkCard);
  res.json({
    pending: rows.filter((r) => r.status === 'pending').sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)),
    approved: rows.filter((r) => r.status === 'approved').sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || '')),
    rejected: rows.filter((r) => r.status === 'rejected').sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || '')),
  });
});

api.post('/tpo/recruiters/:linkId/approve', authenticate, requireRole('tpo'), (req, res) => {
  const link = db.recruiterLinks.find((l) => l.id === req.params.linkId && l.tenantId === req.tenantId);
  if (!link) return res.status(404).json({ error: 'Request not found' });
  if (link.status !== 'pending') return res.status(409).json({ error: `That request is already ${link.status}` });
  link.status = 'approved';
  link.decidedAt = new Date().toISOString();
  link.decidedBy = req.user.name;
  link.reason = '';
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'recruiter.approved', entityType: 'recruiter_link', entityId: link.id, metadata: { recruiter: findUser(link.userId)?.name, company: findCompany(findUser(link.userId)?.companyId)?.name } });
  const recruiter = findUser(link.userId);
  if (recruiter) sendEmail({ to: recruiter.email, subject: `Approved: ${findTenant(link.tenantId)?.name}`, text: `${findTenant(link.tenantId)?.name} approved your recruiter account. You can post drives there now.`, tenantId: link.tenantId, category: 'accountUpdates', event: 'recruiter.approved' }).catch(() => {});
  res.json({ link: linkCard(link) });
});

api.post('/tpo/recruiters/:linkId/reject', authenticate, requireRole('tpo'), (req, res) => {
  const link = db.recruiterLinks.find((l) => l.id === req.params.linkId && l.tenantId === req.tenantId);
  if (!link) return res.status(404).json({ error: 'Request not found' });
  if (link.status !== 'pending') return res.status(409).json({ error: `That request is already ${link.status}` });
  const reason = clean(req.body?.reason);
  if (reason.length < 3) return res.status(422).json({ error: 'Give a reason, so the recruiter knows what to fix' });
  link.status = 'rejected';
  link.reason = reason;
  link.decidedAt = new Date().toISOString();
  link.decidedBy = req.user.name;
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'recruiter.rejected', entityType: 'recruiter_link', entityId: link.id, metadata: { reason } });
  const recruiter = findUser(link.userId);
  if (recruiter) sendEmail({ to: recruiter.email, subject: `Recruiter request declined: ${findTenant(link.tenantId)?.name}`, text: `${findTenant(link.tenantId)?.name} declined your request. Reason: ${reason}`, tenantId: link.tenantId, category: 'accountUpdates', event: 'recruiter.rejected' }).catch(() => {});
  res.json({ link: linkCard(link) });
});

// ---------------------------------------------------------------- tenants (super admin)
api.get('/tenants', authenticate, requireRole('super_admin'), (_req, res) => {
  const rows = db.tenants.map((t) => {
    const students = db.students.filter((s) => s.tenantId === t.id).length;
    const drives = db.drives.filter((d) => d.tenantId === t.id).length;
    const users = db.users.filter((u) => u.tenantId === t.id).length;
    return { ...t, branding: { ...t.settings.branding, logoUrl: logoHref(t) }, counts: { students, drives, users }, subscription: planOf(t.id) };
  });
  res.json({ tenants: rows });
});

api.post('/tenants', authenticate, requireRole('super_admin'), (req, res) => {
  const { name, domain, planId = 'plan-free', tpoName, tpoEmail } = req.body || {};
  if (!name || !domain) return res.status(400).json({ error: 'Name and domain are required' });
  if (db.tenants.some((t) => t.domain === domain)) return res.status(409).json({ error: 'That domain is already onboarded' });
  const tenant = {
    id: nextId('t'), name, domain, status: 'active',
    settings: { maxOffersPerStudent: 1, allowDreamOfferUpgrade: true, defaultMinCgpa: 6.0, maxActiveBacklogs: 2, offerCtcFloor: 6, branding: { logoText: name.split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase(), accent: '#4f46e5', tagline: 'Training & Placement' } },
    createdAt: new Date().toISOString(),
  };
  db.tenants.push(tenant);
  if (tpoEmail) {
    db.users.push({ id: nextId('u'), tenantId: tenant.id, role: 'tpo', email: tpoEmail, name: tpoName || 'Placement Officer', passwordHash: hashPassword('demo123'), status: 'active', createdAt: new Date().toISOString() });
  }
  db.subscriptions.push({ id: nextId('sub'), tenantId: tenant.id, planId, startDate: new Date().toISOString(), endDate: new Date(Date.now() + 365 * 86400000).toISOString(), status: 'active' });
  audit({ tenantId: tenant.id, actorUserId: req.user.id, action: 'tenant.provisioned', entityType: 'tenant', entityId: tenant.id, metadata: { name, planId } });
  res.status(201).json({ tenant: { ...tenant, subscription: planOf(tenant.id) } });
});

api.patch('/tenants/:id', authenticate, requireRole('super_admin'), (req, res) => {
  const tenant = findTenant(req.params.id);
  if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
  const { status, name } = req.body || {};
  if (status && !['active', 'suspended'].includes(status)) return res.status(400).json({ error: 'Status must be active or suspended' });
  const before = tenant.status;
  if (status) tenant.status = status;
  if (name) tenant.name = name;
  audit({ tenantId: tenant.id, actorUserId: req.user.id, action: status === 'suspended' ? 'tenant.suspended' : 'tenant.updated', entityType: 'tenant', entityId: tenant.id, metadata: { before, after: tenant.status } });
  res.json({ tenant: { ...tenant, subscription: planOf(tenant.id) } });
});

api.post('/tenants/:id/subscription', authenticate, requireRole('super_admin'), (req, res) => {
  const tenant = findTenant(req.params.id);
  if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
  const plan = findPlan(req.body?.planId);
  if (!plan) return res.status(400).json({ error: 'Unknown plan' });
  let sub = db.subscriptions.find((s) => s.tenantId === tenant.id);
  const now = new Date();
  const end = new Date(now.getTime() + 365 * 86400000);
  if (sub) {
    sub.planId = plan.id; sub.status = 'active'; sub.startDate = now.toISOString(); sub.endDate = end.toISOString();
  } else {
    sub = { id: nextId('sub'), tenantId: tenant.id, planId: plan.id, startDate: now.toISOString(), endDate: end.toISOString(), status: 'active' };
    db.subscriptions.push(sub);
  }
  if (tenant.status === 'suspended') tenant.status = 'active';
  audit({ tenantId: tenant.id, actorUserId: req.user.id, action: 'subscription.activated', entityType: 'tenant_subscription', entityId: sub.id, metadata: { plan: plan.name, amount: plan.priceYearly } });
  const planPayment = recordPayment({
    userId: req.user.id, tenantId: tenant.id, kind: 'college_plan',
    title: `Plan: ${plan.name}`, detail: `Annual subscription for ${tenant.name}`,
    amount: plan.priceYearly, refId: sub.id,
  });
  res.json({ subscription: planOf(tenant.id), payment: paymentCard(planPayment) });
});

// ---------------------------------------------------------------- platform admin
api.get('/admin/users', authenticate, requireRole('super_admin'), (_req, res) => {
  const rows = db.users.map((u) => ({
    id: u.id, name: u.name, email: u.email, role: u.role, status: u.status,
    tenantId: u.tenantId, college: u.tenantId ? findTenant(u.tenantId)?.name || null : null,
    companyId: u.companyId || null,
  })).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  res.json({ users: rows });
});

api.patch('/admin/users/:id', authenticate, requireRole('super_admin'), (req, res) => {
  const user = findUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const status = req.body?.status;
  if (!['active', 'disabled'].includes(status)) return res.status(400).json({ error: 'Status must be active or disabled' });
  if (user.role === 'super_admin') return res.status(403).json({ error: 'A platform administrator cannot be disabled here' });
  user.status = status;
  audit({ tenantId: user.tenantId, actorUserId: req.user.id, action: `user.${status}`, entityType: 'user', entityId: user.id, metadata: { role: user.role, email: user.email } });
  res.json({ user: { id: user.id, status: user.status } });
});

// ---------------------------------------------------------------- admin: mentors
const mentorAdminRow = (mentor) => {
  const user = findUser(mentor.userId);
  return {
    id: mentor.id, name: user?.name || mentor.name, email: user?.email || mentor.email || '',
    expertise: mentor.expertise || [], ratePerSession: mentor.ratePerSession, bio: mentor.bio || '',
    status: mentor.status, reason: mentor.reason || '', createdAt: mentor.createdAt,
    decidedAt: mentor.decidedAt || null, decidedBy: mentor.decidedBy || null,
    slots: (mentor.slots || []).length,
  };
};

api.get('/admin/mentors', authenticate, requireRole('super_admin'), (_req, res) => {
  const rows = db.mentors.map(mentorAdminRow);
  res.json({
    pending: rows.filter((r) => r.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    active: rows.filter((r) => r.status === 'active').sort((a, b) => a.name.localeCompare(b.name)),
    rejected: rows.filter((r) => r.status === 'rejected').sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || '')),
  });
});

api.post('/admin/mentors/:id/approve', authenticate, requireRole('super_admin'), (req, res) => {
  const mentor = findMentor(req.params.id);
  if (!mentor) return res.status(404).json({ error: 'Mentor not found' });
  if (mentor.status === 'active') return res.status(409).json({ error: 'That mentor is already approved' });
  mentor.status = 'active';
  mentor.reason = '';
  mentor.decidedAt = new Date().toISOString();
  mentor.decidedBy = req.user.name;
  const user = findUser(mentor.userId);
  if (user) user.status = 'active';
  audit({ tenantId: null, actorUserId: req.user.id, action: 'mentor.approved', entityType: 'mentor', entityId: mentor.id, metadata: { name: mentorAdminRow(mentor).name } });
  if (user) sendEmail({ to: user.email, subject: 'Your mentor account is approved', text: `You can sign in and add availability slots now: ${appUrl()}/login`, category: 'accountUpdates', event: 'mentor.approved' }).catch(() => {});
  res.json({ mentor: mentorAdminRow(mentor) });
});

api.post('/admin/mentors/:id/reject', authenticate, requireRole('super_admin'), (req, res) => {
  const mentor = findMentor(req.params.id);
  if (!mentor) return res.status(404).json({ error: 'Mentor not found' });
  if (mentor.status === 'rejected') return res.status(409).json({ error: 'That mentor is already rejected' });
  const reason = clean(req.body?.reason);
  if (reason.length < 3) return res.status(422).json({ error: 'Give a reason, so the mentor knows what to fix' });
  mentor.status = 'rejected';
  mentor.reason = reason;
  mentor.decidedAt = new Date().toISOString();
  mentor.decidedBy = req.user.name;
  audit({ tenantId: null, actorUserId: req.user.id, action: 'mentor.rejected', entityType: 'mentor', entityId: mentor.id, metadata: { reason } });
  const user = findUser(mentor.userId);
  if (user) sendEmail({ to: user.email, subject: 'Your mentor application was declined', text: `Reason: ${reason}`, category: 'accountUpdates', event: 'mentor.rejected' }).catch(() => {});
  res.json({ mentor: mentorAdminRow(mentor) });
});

api.get('/admin/announcements', authenticate, requireRole('super_admin'), (_req, res) => {
  res.json({ announcements: [...db.announcements].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});

api.post('/admin/announcements', authenticate, requireRole('super_admin'), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const message = String(req.body?.message || '').trim();
  if (title.length < 3) return res.status(422).json({ error: 'Give the announcement a title' });
  if (message.length < 5) return res.status(422).json({ error: 'Write the announcement text' });
  const row = {
    id: nextId('ann'), title, message, authorName: req.user.name,
    tenantId: null, audience: 'platform', createdAt: new Date().toISOString(),
  };
  db.announcements.push(row);
  // An announcement nobody can see is not an announcement: every active account gets
  // it in the bell, whatever its role.
  const reached = announceTo(row, db.users.filter((u) => u.status === 'active'));
  audit({ tenantId: null, actorUserId: req.user.id, action: 'announcement.published', entityType: 'announcement', entityId: row.id, metadata: { title, audience: 'platform', reached } });
  res.status(201).json({ announcement: row, reached });
});

// What a signed-in user may read: platform announcements and its own college's.
api.get('/announcements', authenticate, (req, res) => {
  const rows = db.announcements
    .filter((a) => !a.tenantId || a.tenantId === req.tenantId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
  res.json({ announcements: rows });
});

// ---------------------------------------------------------------- college announcements
// A placement cell writes to its own students; the platform announcement above stays
// the super admin's. Same bell, different audience.
api.get('/tpo/announcements', authenticate, requireRole('tpo'), (req, res) => {
  const rows = db.announcements
    .filter((a) => a.tenantId === req.tenantId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
  res.json({ announcements: rows });
});

api.post('/tpo/announcements', authenticate, requireRole('tpo'), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const message = String(req.body?.message || '').trim();
  if (title.length < 3) return res.status(422).json({ error: 'Give the announcement a title' });
  if (message.length < 5) return res.status(422).json({ error: 'Write the announcement text' });
  const tenant = findTenant(req.tenantId);
  const row = {
    id: nextId('ann'), title, message, authorName: req.user.name,
    tenantId: req.tenantId, audience: 'college', createdAt: new Date().toISOString(),
  };
  db.announcements.push(row);
  const reached = announceTo(row, db.users.filter((u) => u.tenantId === req.tenantId && u.role === 'student'));
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'announcement.published', entityType: 'announcement', entityId: row.id, metadata: { title, audience: 'college', reached } });
  res.status(201).json({ announcement: row, reached, college: tenant?.name || '' });
});

// ---------------------------------------------------------------- company verification
// A company record starts as pending. Until now nothing could ever change that, so the
// field was decoration; the platform administrator decides here, and the recruiter is told.
api.get('/admin/companies', authenticate, requireRole('super_admin'), (_req, res) => {
  const rows = db.companies.map((c) => ({
    id: c.id, name: c.name, industry: c.industry || '', website: c.website || '',
    verifiedStatus: c.verifiedStatus || 'pending',
    drives: db.drives.filter((d) => d.companyId === c.id).length,
    recruiters: db.users.filter((u) => u.companyId === c.id && u.role === 'recruiter').map((u) => ({ id: u.id, name: u.name, email: u.email })),
  })).sort((a, b) => (a.verifiedStatus === b.verifiedStatus ? a.name.localeCompare(b.name) : a.verifiedStatus === 'pending' ? -1 : 1));
  res.json({ companies: rows, pending: rows.filter((c) => c.verifiedStatus === 'pending').length });
});

api.post('/admin/companies/:id/verify', authenticate, requireRole('super_admin'), (req, res) => {
  const company = findCompany(req.params.id);
  if (!company) return res.status(404).json({ error: 'Company not found' });
  const status = String(req.body?.status || '');
  if (!['verified', 'rejected', 'pending'].includes(status)) return res.status(422).json({ error: 'Status must be verified, rejected or pending' });
  company.verifiedStatus = status;
  company.verifiedAt = new Date().toISOString();
  company.verifiedBy = req.user.id;
  audit({ tenantId: null, actorUserId: req.user.id, action: `company.${status}`, entityType: 'company', entityId: company.id, metadata: { name: company.name } });
  for (const recruiter of db.users.filter((u) => u.companyId === company.id && u.role === 'recruiter')) {
    notifyUser(recruiter.id, {
      title: status === 'verified' ? 'Company verified' : status === 'rejected' ? 'Company verification declined' : 'Company verification is pending',
      body: status === 'verified'
        ? `${company.name} is verified on the platform.`
        : status === 'rejected'
          ? `The platform administrator could not verify ${company.name}.`
          : `${company.name} is back in the verification queue.`,
      kind: 'company', link: '/recruiter/profile', tenantId: null,
    });
  }
  res.json({ company: { id: company.id, name: company.name, verifiedStatus: company.verifiedStatus } });
});

api.get('/admin/drives', authenticate, requireRole('super_admin'), (_req, res) => {
  const rows = db.drives.map((d) => ({
    id: d.id, roleTitle: d.roleTitle, ctc: d.ctc, status: d.status,
    company: findCompany(d.companyId)?.name || null,
    college: findTenant(d.tenantId)?.name || null,
    applicants: db.applications.filter((a) => a.driveId === d.id).length,
  })).sort((a, b) => String(b.id).localeCompare(String(a.id)));
  res.json({ drives: rows });
});

api.patch('/admin/drives/:id', authenticate, requireRole('super_admin'), (req, res) => {
  const drive = findDrive(req.params.id);
  if (!drive) return res.status(404).json({ error: 'Drive not found' });
  const status = req.body?.status;
  if (!['open', 'closed', 'draft'].includes(status)) return res.status(400).json({ error: 'Status must be open, closed or draft' });
  drive.status = status;
  audit({ tenantId: drive.tenantId, actorUserId: req.user.id, action: 'drive.status_changed', entityType: 'drive', entityId: drive.id, metadata: { status, by: 'platform_admin' } });
  res.json({ drive: { id: drive.id, status: drive.status } });
});

api.get('/plans', authenticate, requireRole('super_admin', 'tpo'), (_req, res) => {
  res.json({ plans: db.plans, subscriptions: db.subscriptions });
});

api.get('/admin/overview', authenticate, requireRole('super_admin'), (_req, res) => {
  res.json({
    totals: {
      tenants: db.tenants.length,
      activeTenants: db.tenants.filter((t) => t.status === 'active').length,
      suspended: db.tenants.filter((t) => t.status === 'suspended').length,
      students: db.students.length,
      drives: db.drives.length,
      applications: db.applications.length,
      mrrYearly: db.subscriptions.filter((s) => s.status === 'active').reduce((sum, s) => sum + (findPlan(s.planId)?.priceYearly || 0), 0),
    },
    tenants: db.tenants.map((t) => ({
      id: t.id, name: t.name, status: t.status,
      students: db.students.filter((s) => s.tenantId === t.id).length,
      drives: db.drives.filter((d) => d.tenantId === t.id).length,
      subscription: planOf(t.id),
    })),
    recentAudit: db.auditLogs.slice(-8).reverse(),
  });
});

// ---------------------------------------------------------------- tenant settings (TPO)
const tenantUsage = (tenantId) => ({
  students: db.students.filter((s) => s.tenantId === tenantId).length,
  drives: db.drives.filter((d) => d.tenantId === tenantId).length,
  tpoUsers: db.users.filter((u) => u.tenantId === tenantId && u.role === 'tpo').length,
});

api.get('/tenant', authenticate, (req, res) => {
  if (!req.tenant) return res.status(400).json({ error: 'No tenant in this session' });
  res.json({ tenant: { ...req.tenant, subscription: planOf(req.tenantId) }, usage: tenantUsage(req.tenantId) });
});

// A college admin can move their own college onto a plan (simulated payment).
api.post('/tenant/subscription', authenticate, requireRole('tpo'), (req, res) => {
  const plan = findPlan(req.body?.planId);
  if (!plan) return res.status(400).json({ error: 'Unknown plan' });
  let sub = db.subscriptions.find((s) => s.tenantId === req.tenantId);
  const start = new Date();
  const end = new Date(start.getTime() + 365 * 86400000);
  if (sub) {
    sub.planId = plan.id; sub.status = 'active'; sub.startDate = start.toISOString(); sub.endDate = end.toISOString();
    delete sub.requestedPlanId;
  } else {
    sub = { id: nextId('sub'), tenantId: req.tenantId, planId: plan.id, startDate: start.toISOString(), endDate: end.toISOString(), status: 'active' };
    db.subscriptions.push(sub);
  }
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'subscription.activated', entityType: 'tenant_subscription', entityId: sub.id, metadata: { plan: plan.name, amount: plan.priceYearly, by: 'college admin' } });
  const planPayment = recordPayment({
    userId: req.user.id, tenantId: req.tenantId, kind: 'college_plan',
    title: `Plan: ${plan.name}`, detail: `Annual subscription for ${req.tenant.name}`,
    amount: plan.priceYearly, refId: sub.id,
  });
  res.json({ subscription: planOf(req.tenantId), usage: tenantUsage(req.tenantId), payment: paymentCard(planPayment) });
});

api.patch('/tenants/settings', authenticate, requireRole('tpo'), (req, res) => {
  const { maxOffersPerStudent, allowDreamOfferUpgrade, defaultMinCgpa, maxActiveBacklogs, offerCtcFloor, branding } = req.body || {};
  const s = req.tenant.settings;
  if (maxOffersPerStudent != null) s.maxOffersPerStudent = Math.max(1, Number(maxOffersPerStudent));
  if (allowDreamOfferUpgrade != null) s.allowDreamOfferUpgrade = !!allowDreamOfferUpgrade;
  if (defaultMinCgpa != null) s.defaultMinCgpa = Number(defaultMinCgpa);
  if (maxActiveBacklogs != null) s.maxActiveBacklogs = Number(maxActiveBacklogs);
  // The CTC floor a student with an accepted offer cannot go below.
  if (offerCtcFloor != null) s.offerCtcFloor = Math.max(0, Number(offerCtcFloor));
  if (branding) s.branding = { ...s.branding, ...branding };
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'tenant.settings_updated', entityType: 'tenant', entityId: req.tenantId, metadata: { ...s } });
  res.json({ tenant: { ...req.tenant, subscription: planOf(req.tenantId) } });
});

// ---------------------------------------------------------------- skills
api.get('/skills', authenticate, (_req, res) => res.json({ skills: db.skills }));

api.get('/students/me', authenticate, requireRole('student'), (req, res) => {
  const student = findStudentByUser(req.user.id);
  if (!student) return res.status(404).json({ error: 'Student profile not found' });
  res.json({ student: studentCard(student), skills: db.skills });
});

api.patch('/students/me', authenticate, requireRole('student'), (req, res) => {
  const student = findStudentByUser(req.user.id);
  if (!student) return res.status(404).json({ error: 'Student profile not found' });
  const { headline, phone, resumeUrl, cgpa, backlogs } = req.body || {};
  if (headline != null) student.headline = String(headline).slice(0, 140);
  if (phone != null) student.phone = String(phone).slice(0, 20);
  // The resume is written only by the upload route; a client cannot point it elsewhere.
  void resumeUrl;
  if (cgpa != null) {
    const next = Math.max(0, Math.min(10, Number(cgpa)));
    if (next !== student.cgpa) {
      student.cgpa = next;
      // A changed CGPA is a new claim: it goes back into the officer's queue.
      student.cgpaStatus = 'pending';
      student.cgpaSubmittedAt = new Date().toISOString();
      student.cgpaVerifiedBy = null;
      student.cgpaVerifiedAt = null;
      student.cgpaNote = null;
      audit({ tenantId: student.tenantId, actorUserId: req.user.id, action: 'cgpa.submitted', entityType: 'student', entityId: student.id, metadata: { cgpa: next } });
    }
  }
  if (backlogs != null) student.backlogs = Math.max(0, Number(backlogs));
  res.json({ student: studentCard(student) });
});

// ---------------------------------------------------------------- resume uploads
const RESUME_LIMIT = 5 * 1024 * 1024;

/** Only the owner, their TPO and a recruiter they applied to may open a resume. */
function canReadResume(req, student) {
  if (!student) return false;
  if (req.user.role === 'student') return findStudentByUser(req.user.id)?.id === student.id;
  if (req.user.role === 'tpo') return student.tenantId === req.tenantId;
  if (req.user.role === 'mentor') {
    // A mentor may open the resume of a student who booked a session with them.
    const mentor = findMentorByUser(req.user.id);
    return !!mentor && db.bookings.some((b) => b.mentorId === mentor.id && b.studentUserId === student.userId);
  }
  if (req.user.role === 'recruiter') {
    return db.applications.some((a) => {
      if (a.studentId !== student.id) return false;
      const drive = findDrive(a.driveId);
      return !!drive && drive.companyId === req.user.companyId;
    });
  }
  return false;
}

api.post('/students/me/resume', authenticate, requireRole('student'), requireActivePlan,
  express.raw({ type: 'application/pdf', limit: RESUME_LIMIT + 1024 }), async (req, res, next) => {
    try {
      const student = findStudentByUser(req.user.id);
      if (!student) return res.status(404).json({ error: 'Student profile not found' });
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) return res.status(422).json({ error: 'Send the PDF as the request body with Content-Type: application/pdf' });
      if (buffer.length > RESUME_LIMIT) return res.status(413).json({ error: 'Resume must be 5 MB or smaller' });
      if (!looksLikePdf(buffer)) return res.status(415).json({ error: 'That file is not a PDF' });
      const original = String(req.get('x-filename') || 'resume.pdf').slice(0, 120);
      if (!/\.pdf$/i.test(original)) return res.status(415).json({ error: 'Resume must be a .pdf file' });

      const replaced = !!student.resume;
      // A resume is part of the same submission, so it re-opens CGPA approval
      // whenever the claim has not been approved yet.
      if (student.cgpaStatus !== 'approved') {
        student.cgpaStatus = 'pending';
        student.cgpaSubmittedAt = new Date().toISOString();
        student.cgpaVerifiedBy = null;
        student.cgpaVerifiedAt = null;
        audit({ tenantId: student.tenantId, actorUserId: req.user.id, action: 'cgpa.submitted', entityType: 'student', entityId: student.id, metadata: { cgpa: student.cgpa, withResume: true } });
      }
      const asset = await putResume(buffer, { tenantId: student.tenantId, filename: original });
      const previous = student.resume;
      student.resume = { ...asset, uploadedAt: new Date().toISOString() };
      student.resumeUrl = `/api/v1/resumes/${student.id}`;
      await removeResume(previous);
      audit({
        tenantId: student.tenantId, actorUserId: req.user.id,
        action: replaced ? 'resume.replaced' : 'resume.uploaded', entityType: 'student', entityId: student.id,
        metadata: { provider: asset.provider, bytes: asset.bytes, filename: asset.filename },
      });
      res.status(replaced ? 200 : 201).json({ student: studentCard(student), storage: resumeStorageInfo() });
    } catch (err) { next(err); }
  });

api.delete('/students/me/resume', authenticate, requireRole('student'), async (req, res, next) => {
  try {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Student profile not found' });
    if (!student.resume) return res.status(404).json({ error: 'No resume uploaded yet' });
    const asset = student.resume;
    student.resume = null;
    student.resumeUrl = '';
    await removeResume(asset);
    audit({
      tenantId: student.tenantId, actorUserId: req.user.id, action: 'resume.deleted',
      entityType: 'student', entityId: student.id, metadata: { provider: asset.provider, filename: asset.filename },
    });
    res.json({ student: studentCard(student) });
  } catch (err) { next(err); }
});

api.post('/students/me/marksheet', authenticate, requireRole('student'), requireActivePlan,
  express.raw({ type: 'application/pdf', limit: RESUME_LIMIT + 1024 }), async (req, res, next) => {
    try {
      const student = findStudentByUser(req.user.id);
      if (!student) return res.status(404).json({ error: 'Student profile not found' });
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) return res.status(422).json({ error: 'Send the marksheet PDF as the request body' });
      if (buffer.length > RESUME_LIMIT) return res.status(413).json({ error: 'Marksheet must be 5 MB or smaller' });
      if (!looksLikePdf(buffer)) return res.status(415).json({ error: 'That file is not a PDF' });
      const filename = String(req.get('x-filename') || 'marksheet.pdf').slice(0, 120);
      if (!/\.pdf$/i.test(filename)) return res.status(415).json({ error: 'Marksheet must be a .pdf file' });

      const previous = student.marksheet;
      const asset = await putMarksheet(buffer, { tenantId: student.tenantId, filename });
      student.marksheet = { ...asset, uploadedAt: new Date().toISOString() };
      student.cgpaStatus = 'pending';
      student.cgpaSubmittedAt = new Date().toISOString();
      student.cgpaVerifiedBy = null;
      student.cgpaVerifiedAt = null;
      student.cgpaNote = null;
      await removeResume(previous);
      audit({
        tenantId: student.tenantId, actorUserId: req.user.id, action: 'marksheet.uploaded',
        entityType: 'student', entityId: student.id, metadata: { filename: asset.filename, bytes: asset.bytes },
      });
      res.status(previous ? 200 : 201).json({ student: studentCard(student) });
    } catch (err) { next(err); }
  });

api.get('/resumes/:studentId', authenticate, async (req, res, next) => {
  try {
  const student = findStudent(req.params.studentId);
  // A student from another college, a recruiter with no application and anyone else
  // gets the same 404 as a resume that does not exist.
  if (!student || !student.resume || !canReadResume(req, student)) {
    return res.status(404).json({ error: 'Resume not found' });
  }
  const cached = cachedResumePath(student.resume);
  if (cached) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${(student.resume.filename || 'resume.pdf').replace(/"/g, '')}"`);
    return res.sendFile(cached);
  }
  if (student.resume.provider === 'cloudinary') {
    // Stream the bytes ourselves so the browser always gets a real PDF it can show
    // inline, whatever content type Cloudinary serves the raw asset with.
    // New uploads are public raw assets; a resume stored before that change is an
    // authenticated asset, so try that type too rather than failing the view.
    let upstream = await fetch(resumeDownloadUrl(student.resume, 'upload'));
    if (!upstream.ok) upstream = await fetch(resumeDownloadUrl(student.resume, 'authenticated'));
    if (!upstream.ok) return res.status(502).json({ error: 'Resume storage is not reachable' });
    const bytes = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${(student.resume.filename || 'resume.pdf').replace(/"/g, '')}"`);
    return res.send(bytes);
  }
  const file = localResumePath(student.resume);
  if (!file) return res.status(404).json({ error: 'The resume file is no longer on this computer. Upload the resume again from Profile & resume.', code: 'resume_file_missing' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${(student.resume.filename || 'resume.pdf').replace(/"/g, '')}"`);
  res.sendFile(file);
  } catch (err) { next(err); }
});

api.get('/marksheets/:studentId', authenticate, async (req, res, next) => {
  try {
    const student = findStudent(req.params.studentId);
    const allowed = student && (
      (req.user.role === 'student' && findStudentByUser(req.user.id)?.id === student.id) ||
      (req.user.role === 'tpo' && student.tenantId === req.tenantId)
    );
    if (!allowed || !student.marksheet) return res.status(404).json({ error: 'Marksheet not found' });
    const asset = student.marksheet;
    const cached = cachedResumePath(asset);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${(asset.filename || 'marksheet.pdf').replace(/"/g, '')}"`);
    if (cached) return res.sendFile(cached);
    if (asset.provider === 'cloudinary') {
      let upstream = await fetch(resumeDownloadUrl(asset, 'upload'));
      if (!upstream.ok) upstream = await fetch(resumeDownloadUrl(asset, 'authenticated'));
      if (!upstream.ok) return res.status(502).json({ error: 'Marksheet storage is not reachable' });
      return res.send(Buffer.from(await upstream.arrayBuffer()));
    }
    const file = localResumePath(asset);
    if (!file) return res.status(404).json({ error: 'The marksheet file is no longer on this computer. Upload the marksheet again.', code: 'marksheet_file_missing' });
    return res.sendFile(file);
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------- college logo
// One upload path: the same storage module that takes resumes. A college uploads
// its logo at registration or later from its own settings, and every place that
// draws the college mark shows it. With no logo the initials monogram stays.
api.post('/colleges/me/logo', authenticate, requireRole('tpo'), requireActivePlan,
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: LOGO_LIMIT + 1024 }), async (req, res, next) => {
    try {
      const tenant = findTenant(req.tenantId);
      if (!tenant) return res.status(404).json({ error: 'College not found' });
      const mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) return res.status(422).json({ error: 'Send the image as the request body with Content-Type: image/png, image/jpeg or image/webp' });
      if (buffer.length > LOGO_LIMIT) return res.status(413).json({ error: 'Logo must be 1 MB or smaller' });
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return res.status(415).json({ error: 'Logo must be a PNG, JPEG or WebP image' });
      if (!looksLikeLogo(buffer, mime)) return res.status(415).json({ error: 'That file is not the image type it claims to be' });
      const original = String(req.get('x-filename') || 'logo').slice(0, 120);

      const previous = tenant.settings?.branding?.logo || null;
      const asset = await putLogo(buffer, { tenantId: tenant.id, filename: original, mime });
      tenant.settings = tenant.settings || {};
      tenant.settings.branding = tenant.settings.branding || {};
      tenant.settings.branding.logo = { ...asset, uploadedAt: new Date().toISOString() };
      await removeLogo(previous);
      audit({
        tenantId: tenant.id, actorUserId: req.user.id,
        action: previous ? 'college.logo.replaced' : 'college.logo.uploaded', entityType: 'tenant', entityId: tenant.id,
        metadata: { provider: asset.provider, bytes: asset.bytes, mime: asset.mime, filename: asset.filename },
      });
      res.status(previous ? 200 : 201).json({ tenant: publicTenant(tenant), storage: logoStorageInfo() });
    } catch (err) { next(err); }
  });

// The college profile: the fields a placement cell can change about itself. The
// logo has its own upload route above; everything else lands here.
api.patch('/college/profile', authenticate, requireRole('tpo'), (req, res) => {
  const tenant = findTenant(req.tenantId);
  if (!tenant) return res.status(404).json({ error: 'College not found' });
  const body = req.body || {};
  const errors = {};

  const name = body.name === undefined ? tenant.name : String(body.name).trim();
  if (name.length < 2 || name.length > 80) errors.name = 'College name must be 2 to 80 characters.';

  const city = body.city === undefined ? (tenant.city || '') : String(body.city).trim();
  if (city.length > 60) errors.city = 'City must be 60 characters or fewer.';

  const domain = body.domain === undefined ? tenant.domain : String(body.domain).trim().toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) errors.domain = 'Domain must look like college.edu.';

  const branding = { ...tenant.settings.branding };
  if (body.branding && typeof body.branding === 'object') {
    if (body.branding.logoText !== undefined) {
      const logoText = String(body.branding.logoText).trim().toUpperCase();
      if (!/^[A-Z0-9]{1,3}$/.test(logoText)) errors.logoText = 'Short code must be 1 to 3 letters or digits.';
      else branding.logoText = logoText;
    }
    if (body.branding.accent !== undefined) {
      const accent = String(body.branding.accent).trim();
      if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(accent)) errors.accent = 'Accent must be a hex colour like #10306b.';
      else branding.accent = accent;
    }
    if (body.branding.tagline !== undefined) {
      const tagline = String(body.branding.tagline).trim();
      if (tagline.length > 80) errors.tagline = 'Tagline must be 80 characters or fewer.';
      else branding.tagline = tagline;
    }
  }

  if (Object.keys(errors).length) {
    const first = Object.values(errors)[0];
    return res.status(422).json({ error: first, errors });
  }
  // A domain that another college already owns is a conflict, not a bad field.
  const clashDomain = db.tenants.find((t) => t.id !== tenant.id && String(t.domain || '').toLowerCase() === domain);
  if (clashDomain) {
    return res.status(409).json({ error: `${clashDomain.name} already uses ${domain}. Pick another domain.`, errors: { domain: 'Already taken' } });
  }

  const before = { name: tenant.name, city: tenant.city || '', domain: tenant.domain, branding: { ...tenant.settings.branding } };
  tenant.name = name;
  tenant.city = city;
  tenant.domain = domain;
  tenant.settings.branding = branding;
  audit({
    tenantId: tenant.id, actorUserId: req.user.id, action: 'college.profile_updated', entityType: 'tenant', entityId: tenant.id,
    metadata: { before: { name: before.name, city: before.city, domain: before.domain }, after: { name, city, domain }, branding: { logoText: branding.logoText, accent: branding.accent, tagline: branding.tagline } },
  });
  res.json({ tenant: publicTenant(tenant) });
});

api.delete('/colleges/me/logo', authenticate, requireRole('tpo'), async (req, res, next) => {
  try {
    const tenant = findTenant(req.tenantId);
    if (!tenant) return res.status(404).json({ error: 'College not found' });
    const asset = tenant.settings?.branding?.logo;
    if (!asset) return res.status(404).json({ error: 'This college has no logo yet' });
    delete tenant.settings.branding.logo;
    await removeLogo(asset);
    audit({
      tenantId: tenant.id, actorUserId: req.user.id, action: 'college.logo.deleted',
      entityType: 'tenant', entityId: tenant.id, metadata: { provider: asset.provider, filename: asset.filename },
    });
    res.json({ tenant: publicTenant(tenant) });
  } catch (err) { next(err); }
});

/** Public: a college logo is drawn on the marketing page and to every role. */
api.get('/logos/:tenantId', (req, res) => {
  const tenant = findTenant(req.params.tenantId);
  const asset = tenant?.settings?.branding?.logo;
  if (!tenant || !asset) return res.status(404).json({ error: 'No logo for that college' });
  if (asset.provider === 'cloudinary') {
    if (asset.url) return res.redirect(302, asset.url);
    return res.status(502).json({ error: 'Logo storage is not reachable' });
  }
  const file = asset.provider === 'seed' ? seedLogoPath(asset) : localLogoPath(asset);
  if (!file) return res.status(404).json({ error: 'The logo file is no longer on this computer. Upload the logo again.', code: 'logo_file_missing' });
  res.setHeader('Content-Type', asset.mime || 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.sendFile(file);
});

// ---------------------------------------------------------------- profile photos
// Every role has a face. One upload path for all of them: the same storage module
// that takes resumes and college logos, the same image types, the same 1 MB limit.
// The browser centre-crops to a square before sending, so a photo is never stretched
// by a container and never distorts.
api.post('/me/photo', authenticate,
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: PHOTO_LIMIT + 1024 }), async (req, res, next) => {
    try {
      const mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) return res.status(422).json({ error: 'Send the image as the request body with Content-Type: image/png, image/jpeg or image/webp' });
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return res.status(415).json({ error: 'A profile photo must be a PNG, JPEG or WebP image' });
      if (buffer.length > PHOTO_LIMIT) return res.status(413).json({ error: 'Profile photo must be 1 MB or smaller' });
      if (!looksLikePhoto(buffer, mime)) return res.status(415).json({ error: 'That file is not the image type it claims to be' });
      const original = String(req.get('x-filename') || 'photo').slice(0, 120);

      const previous = req.user.photo || null;
      const asset = await putPhoto(buffer, { tenantId: req.tenantId, filename: original, mime });
      req.user.photo = { ...asset, uploadedAt: new Date().toISOString() };
      await removePhoto(previous);
      audit({
        tenantId: req.tenantId, actorUserId: req.user.id,
        action: previous ? 'user.photo.replaced' : 'user.photo.uploaded', entityType: 'user', entityId: req.user.id,
        metadata: { bytes: asset.bytes, mime: asset.mime, filename: asset.filename },
      });
      res.status(previous ? 200 : 201).json({ user: publicUser(req.user) });
    } catch (err) { next(err); }
  });

api.delete('/me/photo', authenticate, async (req, res, next) => {
  try {
    const asset = req.user.photo;
    if (!asset) return res.status(404).json({ error: 'You have no profile photo yet' });
    delete req.user.photo;
    await removePhoto(asset);
    audit({
      tenantId: req.tenantId, actorUserId: req.user.id, action: 'user.photo.deleted',
      entityType: 'user', entityId: req.user.id, metadata: { filename: asset.filename },
    });
    res.json({ user: publicUser(req.user) });
  } catch (err) { next(err); }
});

/**
 * The bytes, for any signed-in surface that draws a face. Deliberately public like
 * the college logo route: an <img> cannot send a bearer token, and a photo is drawn
 * to other people by design. What it never does is name the store: a Cloudinary copy
 * is read here and streamed, not redirected to.
 */
api.get('/photos/:userId', async (req, res, next) => {
  try {
    const user = findUser(req.params.userId);
    const asset = user?.photo;
    if (!asset) return res.status(404).json({ error: 'No photo for that person' });
    const bytes = await photoBytes(asset);
    if (!bytes) return res.status(404).json({ error: 'The photo file is no longer available. Upload it again.', code: 'photo_file_missing' });
    res.setHeader('Content-Type', bytes.mime || 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(bytes.buffer);
  } catch (err) { next(err); }
});

api.get('/students', authenticate, requireRole('tpo'), (req, res) => {
  const rows = db.students.filter((s) => s.tenantId === req.tenantId).map(studentCard);
  res.json({ students: rows });
});

api.get('/students/:id', authenticate, requireRole('tpo'), (req, res) => {
  const student = findStudent(req.params.id);
  if (!student || student.tenantId !== req.tenantId) return res.status(404).json({ error: 'Student not found' });
  res.json({ student: studentCard(student), applications: db.applications.filter((a) => a.studentId === student.id).map(applicationCard) });
});

api.patch('/students/:id', authenticate, requireRole('tpo'), async (req, res) => {
  const student = findStudent(req.params.id);
  if (!student || student.tenantId !== req.tenantId) return res.status(404).json({ error: 'Student not found' });
  if (req.body?.profileVerified != null) {
    student.profileVerified = !!req.body.profileVerified;
    if (persistence?.setStudentVerified) {
      try { await persistence.setStudentVerified(student.id, student.profileVerified); } catch { /* the working copy is still updated */ }
    }
  }
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'student.profile_verified', entityType: 'student', entityId: student.id, metadata: { verified: student.profileVerified } });
  res.json({ student: studentCard(student) });
});

// A student the college enrolled without an email gets one here, so the emailed
// routes work for them afterwards. The change is written to the database, so any
// instance answers with the new address.
api.patch('/tpo/students/:id/email', authenticate, requireRole('tpo'), async (req, res) => {
  const student = findStudent(req.params.id);
  if (!student || student.tenantId !== req.tenantId) return res.status(404).json({ error: 'Student not found' });
  const user = findUser(student.userId);
  if (!user) return res.status(404).json({ error: 'That student has no account yet' });
  // Strict here: this address receives reset codes, so a guess is worse than a refusal.
  const email = clean(req.body?.email || '').toLowerCase();
  if (!emailOk(email)) return res.status(422).json({ error: 'Enter a valid email address, like riya@tapi.edu' });
  const clash = db.users.find((u) => u.id !== user.id && u.tenantId === req.tenantId && (u.email || '').toLowerCase() === email);
  if (clash) return res.status(409).json({ error: 'Another account at this college already uses that email' });
  const before = user.email || '';
  if (before === email) return res.json({ student: studentCard(student), message: 'That email is already on file.' });
  user.email = email;
  user.emailVerified = true;
  if (persistence?.setUserEmail) {
    try { await persistence.setUserEmail(user.id, email); } catch { /* the working copy is still updated */ }
  }
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'student.email_set', entityType: 'student', entityId: student.id, metadata: { before, after: email } });
  res.json({ student: studentCard(student), message: `${student.rollNo}'s email saved.` });
});

// ---------------------------------------------------------------- the college enrols its own students
// A placement cell adds a fresher who has not signed up, or uploads the whole batch
// from a CSV. The CGPA the officer types is the approved one: the officer is the one
// who checks the marksheet.
const STUDENT_BRANCHES = ['CSE', 'IT', 'ECE', 'MECH', 'CIVIL', 'DESIGN', 'BCOM', 'BBA'];
const newPassword = () => `${Math.random().toString(36).slice(2, 8)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

function addStudentFor(req, input = {}) {
  const tenantId = req.tenantId;
  const tenant = findTenant(tenantId);
  if (!tenant) return { error: 'College not found' };
  if (tenant.status !== 'active') return { error: `${tenant.name} is suspended` };
  const name = clean(input.name);
  const rollNo = clean(input.rollNo).toUpperCase();
  const branch = clean(input.branch).toUpperCase();
  const gradYear = Number(input.gradYear);
  const cgpa = Number(input.cgpa);
  const backlogs = Number(input.backlogs || 0);
  // A college may enrol a student who has no email address. That account signs in with
  // its roll number and reaches the app with a temporary password.
  const email = completeEmail(input.email || '').toLowerCase();
  const password = String(input.password || '').trim() || newPassword();
  if (name.length < 3) return { error: 'Enter the full name' };
  if (!/^[A-Z0-9-]{3,16}$/.test(rollNo)) return { error: 'Roll number must be 3 to 16 letters, digits or dashes' };
  if (!branch) return { error: 'Pick a branch' };
  if (!STUDENT_BRANCHES.includes(branch)) return { error: `Branch must be one of ${STUDENT_BRANCHES.join(', ')}` };
  if (!Number.isFinite(gradYear) || gradYear < 2020 || gradYear > 2035) return { error: 'Graduation year must be between 2020 and 2035' };
  if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) return { error: 'CGPA must be between 0 and 10' };
  if (!Number.isFinite(backlogs) || backlogs < 0 || backlogs > 20) return { error: 'Active backlogs must be between 0 and 20' };
  if (email && !emailOk(email)) return { error: 'Enter a valid email address, or leave it blank if the student has none' };
  if (password.length < 6) return { error: 'The starting password needs at least 6 characters' };
  if (email && db.users.some((u) => u.tenantId === tenantId && (u.email || '').toLowerCase() === email)) return { error: 'That email is already registered at this college' };
  if (db.students.some((s) => s.tenantId === tenantId && s.rollNo.toUpperCase() === rollNo)) return { error: 'That roll number is already registered at this college' };
  const sub = db.subscriptions.find((s) => s.tenantId === tenantId && ['active', 'trial'].includes(s.status));
  const plan = sub ? findPlan(sub.planId) : null;
  if (plan && db.students.filter((s) => s.tenantId === tenantId).length >= plan.maxStudents) {
    return { error: `${tenant.name} has reached its ${plan.maxStudents} student limit on the ${plan.name} plan` };
  }
  const now = new Date().toISOString();
  const user = {
    id: nextId('u'), tenantId, role: 'student', email, name, passwordHash: hashPassword(password),
    status: 'active', createdAt: now, emailVerified: true, addedBy: req.user.id,
  };
  db.users.push(user);
  const student = {
    id: nextId('s'), tenantId, userId: user.id, rollNo, branch, gradYear, cgpa, backlogs,
    phone: '', resumeUrl: '', headline: '', profileVerified: false,
    // The officer entered and checked this CGPA, so it is already approved.
    cgpaStatus: 'approved', cgpaSubmittedAt: now, cgpaDecidedAt: now, cgpaDecidedBy: req.user.id,
    marksheet: null, createdAt: now, addedBy: req.user.id,
  };
  db.students.push(student);
  audit({ tenantId, actorUserId: req.user.id, action: 'student.added_by_college', entityType: 'student', entityId: student.id, metadata: { rollNo, branch, gradYear, source: input.source || 'single' } });
  return { student, password };
}

api.post('/tpo/students', authenticate, requireRole('tpo'), (req, res) => {
  const out = addStudentFor(req, req.body || {});
  if (out.error) return res.status(422).json({ error: out.error });
  res.status(201).json({
    student: studentCard(out.student),
    tempPassword: out.password,
    message: `${out.student.rollNo} added to ${findTenant(req.tenantId)?.name || 'the college'}.`,
  });
});

api.post('/tpo/students/bulk', authenticate, requireRole('tpo'), (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) return res.status(422).json({ error: 'The file has no rows to import.' });
  if (rows.length > 500) return res.status(422).json({ error: 'Import up to 500 students at a time. Split the file and try again.' });
  const results = [];
  let added = 0;
  rows.forEach((row, i) => {
    const out = addStudentFor(req, { ...row, source: 'bulk' });
    // The line number is the row's line in the uploaded file, header included.
    if (out.error) {
      results.push({ line: i + 2, rollNo: clean(row.rollNo).toUpperCase(), name: clean(row.name), ok: false, error: out.error });
      return;
    }
    added += 1;
    results.push({ line: i + 2, rollNo: out.student.rollNo, name: clean(row.name), ok: true, error: null, tempPassword: out.password });
  });
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'student.bulk_imported', entityType: 'tenant', entityId: req.tenantId, metadata: { rows: rows.length, added, failed: rows.length - added } });
  res.status(added ? 201 : 200).json({ added, failed: rows.length - added, results });
});

// ---------------------------------------------------------------- CGPA approval
// A student's CGPA counts for eligibility only after the placement cell approves it.
api.get('/tpo/cgpa/pending', authenticate, requireRole('tpo'), (req, res) => {
  const rows = db.students
    .filter((s) => s.tenantId === req.tenantId && (s.cgpaStatus || 'not_submitted') !== 'approved')
    .map((s) => {
      const card = studentCard(s);
      return {
        id: s.id, name: card.name, rollNo: s.rollNo, branch: s.branch, gradYear: s.gradYear,
        cgpa: s.cgpa, backlogs: s.backlogs, cgpaStatus: s.cgpaStatus || 'not_submitted',
        submittedAt: s.cgpaSubmittedAt || null, note: s.cgpaNote || null,
        marksheet: card.marksheet,
      };
    })
    .sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
  res.json({ pending: rows });
});

api.patch('/tpo/students/:id/cgpa', authenticate, requireRole('tpo'), (req, res) => {
  const student = findStudent(req.params.id);
  if (!student || student.tenantId !== req.tenantId) return res.status(404).json({ error: 'Student not found' });
  const status = req.body?.status;
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected' });
  if (status === 'approved' && !student.marksheet) {
    return res.status(422).json({ error: 'The student must upload a marksheet before CGPA can be approved.' });
  }
  if (status === 'rejected' && !String(req.body?.note || '').trim()) {
    return res.status(422).json({ error: 'Say why the CGPA was rejected so the student can fix it' });
  }
  student.cgpaStatus = status;
  student.cgpaVerifiedBy = req.user.id;
  student.cgpaVerifiedAt = new Date().toISOString();
  student.cgpaNote = req.body?.note ? String(req.body.note).slice(0, 200) : null;
  audit({
    tenantId: req.tenantId, actorUserId: req.user.id, action: `cgpa.${status}`, entityType: 'student',
    entityId: student.id, metadata: { cgpa: student.cgpa, note: student.cgpaNote },
  });
  res.json({ student: studentCard(student) });
});

api.post('/students/skills', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
  const student = findStudentByUser(req.user.id);
  const { skillId, evidenceUrl } = req.body || {};
  const skill = findSkill(skillId);
  if (!student || !skill) return res.status(400).json({ error: 'Unknown skill' });
  // Object storage isolation: a path must sit under this college's prefix.
  if (evidenceUrl && String(evidenceUrl).startsWith('/') && !String(evidenceUrl).startsWith(`/${student.tenantId}/`)) {
    return res.status(403).json({ error: 'That file belongs to another college' });
  }
  let row = db.studentSkills.find((s) => s.studentId === student.id && s.skillId === skillId);
  if (row && row.badgeStatus === 'verified') return res.status(409).json({ error: `${skill.name} is already verified` });
  if (row) {
    row.evidenceUrl = evidenceUrl ? String(evidenceUrl) : row.evidenceUrl;
    row.badgeStatus = evidenceUrl ? 'pending' : 'self_claimed';
    row.updatedAt = new Date().toISOString();
  } else {
    row = {
      id: nextId('ss'), tenantId: student.tenantId, studentId: student.id, skillId,
      score: null, evidenceUrl: evidenceUrl ? String(evidenceUrl) : null,
      badgeStatus: evidenceUrl ? 'pending' : 'self_claimed', verifiedBy: null, verifiedAt: null, note: null,
      updatedAt: new Date().toISOString(),
    };
    db.studentSkills.push(row);
  }
  audit({ tenantId: student.tenantId, actorUserId: req.user.id, action: 'skill.claimed', entityType: 'student_skill', entityId: row.id, metadata: { skill: skill.name, status: row.badgeStatus } });
  res.status(201).json({ badge: { ...row, skillName: skill.name } });
});

api.get('/tpo/skills/pending', authenticate, requireRole('tpo'), (req, res) => {
  const rows = db.studentSkills.filter((s) => s.tenantId === req.tenantId && s.badgeStatus === 'pending').map((s) => {
    const student = findStudent(s.studentId);
    const studentUser = student ? findUser(student.userId) : null;
    return { ...s, skillName: findSkill(s.skillId)?.name, studentName: studentUser?.name || '', photoUrl: photoHref(studentUser), rollNo: student?.rollNo, branch: student?.branch };
  });
  const recent = db.studentSkills.filter((s) => s.tenantId === req.tenantId && ['verified', 'rejected'].includes(s.badgeStatus))
    .sort((a, b) => String(b.verifiedAt).localeCompare(String(a.verifiedAt))).slice(0, 8)
    .map((s) => {
      const studentUser = findStudent(s.studentId) ? findUser(findStudent(s.studentId).userId) : null;
      return { ...s, skillName: findSkill(s.skillId)?.name, studentName: studentUser?.name || '', photoUrl: photoHref(studentUser) };
    });
  res.json({ pending: rows, recent });
});

api.patch('/tpo/skills/:id/verify', authenticate, requireRole('tpo'), (req, res) => {
  const row = db.studentSkills.find((s) => s.id === req.params.id);
  if (!row || row.tenantId !== req.tenantId) return res.status(404).json({ error: 'Badge request not found' });
  const status = req.body?.status;
  if (!['verified', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be verified or rejected' });
  row.badgeStatus = status;
  row.verifiedBy = req.user.id;
  row.verifiedAt = new Date().toISOString();
  row.note = req.body?.note || null;
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: `skill.${status}`, entityType: 'student_skill', entityId: row.id, metadata: { skill: findSkill(row.skillId)?.name } });
  notifyBadge(row, status);
  res.json({ badge: { ...row, skillName: findSkill(row.skillId)?.name } });
});

// ---------------------------------------------------------------- assessments
api.post('/assessments/:skillId/start', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
  const student = findStudentByUser(req.user.id);
  const skill = findSkill(req.params.skillId);
  if (!student || !skill) return res.status(404).json({ error: 'Unknown skill' });
  const existing = db.studentSkills.find((s) => s.studentId === student.id && s.skillId === skill.id);
  if (existing && existing.badgeStatus === 'verified') return res.status(409).json({ error: `${skill.name} is already verified` });

  // A failed attempt starts a cooldown so the bank cannot be brute-forced.
  const settings = assessmentSettings();
  const last = [...db.attempts].reverse().find((a) => a.userId === req.user.id && a.skillId === skill.id);
  if (last && !last.passed) {
    // 0 is a valid cooldown (no wait), so it must not fall back to the default.
    const cooldown = settings.cooldownMinutes == null ? 60 : Number(settings.cooldownMinutes);
    const readyAt = new Date(last.submittedAt).getTime() + cooldown * 60 * 1000;
    if (Date.now() < readyAt) {
      return res.status(429).json({
        error: `You can try ${skill.name} again after ${new Date(readyAt).toISOString().slice(0, 16).replace('T', ' ')}.`,
        retryAt: new Date(readyAt).toISOString(),
      });
    }
  }
  const issued = issueAssessment(req.user.id, skill.id);
  if (!issued) return res.status(404).json({ error: 'No question bank for that skill yet' });
  if (issued.blocked) return res.status(429).json({ error: issued.blocked, attemptsUsed: issued.attemptsUsed, maxAttempts: issued.maxAttempts });
  res.json({ assessment: { ...issued, skillName: skill.name } });
});

api.post('/assessments/:skillId/submit', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
  const student = findStudentByUser(req.user.id);
  const { token, answers } = req.body || {};
  const result = gradeAssessment(token, answers || []);
  if (!result) return res.status(400).json({ error: 'Assessment session expired. Start again.' });
  audit({
    tenantId: student.tenantId, actorUserId: req.user.id,
    action: result.passed ? 'assessment.passed' : 'assessment.failed', entityType: 'assessment', entityId: result.id,
    metadata: { skill: findSkill(req.params.skillId)?.name, score: result.score, correct: result.correct, total: result.total, timedOut: result.timedOut },
  });
  const skillId = req.params.skillId;
  let row = db.studentSkills.find((s) => s.studentId === student.id && s.skillId === skillId);
  if (!row) {
    row = { id: nextId('ss'), tenantId: student.tenantId, studentId: student.id, skillId, score: null, evidenceUrl: null, badgeStatus: 'self_claimed', verifiedBy: null, verifiedAt: null, note: null, updatedAt: new Date().toISOString() };
    db.studentSkills.push(row);
  }
  row.score = result.score;
  row.updatedAt = new Date().toISOString();
  if (result.passed) {
    row.badgeStatus = 'verified';
    row.verifiedBy = 'system';
    row.verifiedAt = new Date().toISOString();
    row.note = `Assessment ${result.correct}/${result.total}`;
    audit({ tenantId: student.tenantId, actorUserId: req.user.id, action: 'skill.verified', entityType: 'student_skill', entityId: row.id, metadata: { skill: findSkill(skillId)?.name, score: result.score, source: 'assessment' } });
  }
  res.json({ result, badge: { ...row, skillName: findSkill(skillId)?.name } });
});

// ---------------------------------------------------------------- attempts and settings
api.get('/students/me/attempts', authenticate, requireRole('student'), (req, res) => {
  const rows = db.attempts
    .filter((a) => a.userId === req.user.id)
    .map((a) => ({ ...a, skillName: findSkill(a.skillId)?.name || a.skillId }))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  res.json({ attempts: rows, settings: assessmentSettings() });
});

api.get('/admin/assessment-settings', authenticate, requireRole('super_admin'), (_req, res) => {
  res.json({ settings: assessmentSettings() });
});

api.patch('/admin/assessment-settings', authenticate, requireRole('super_admin'), (req, res) => {
  const row = assessmentSettings();
  const { bankSize, passThreshold, timeLimitMinutes, cooldownMinutes } = req.body || {};
  if (bankSize != null) row.bankSize = Math.max(1, Math.min(20, Number(bankSize)));
  if (passThreshold != null) row.passThreshold = Math.max(1, Math.min(100, Number(passThreshold)));
  if (timeLimitMinutes != null) row.timeLimitMinutes = Math.max(1, Math.min(120, Number(timeLimitMinutes)));
  if (cooldownMinutes != null) row.cooldownMinutes = Math.max(0, Math.min(1440, Number(cooldownMinutes)));
  audit({ tenantId: null, actorUserId: req.user.id, action: 'assessment.settings_changed', entityType: 'settings', entityId: 'assessment', metadata: { ...row } });
  res.json({ settings: row });
});

// ---------------------------------------------------------------- companies
api.get('/companies', authenticate, requireRole('tpo', 'recruiter'), (_req, res) => res.json({ companies: db.companies }));

api.post('/companies', authenticate, requireRole('tpo', 'recruiter'), (req, res) => {
  const { name, industry, website } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Company name is required' });
  const company = { id: nextId('c'), name, industry: industry || 'Other', website: website || '', verifiedStatus: 'pending' };
  db.companies.push(company);
  res.status(201).json({ company });
});

// ---------------------------------------------------------------- drives
api.get('/drives', authenticate, (req, res) => {
  const { role } = req.user;
  if (role === 'student') {
    const student = findStudentByUser(req.user.id);
    const skills = db.studentSkills.filter((s) => s.studentId === student.id);
    const apps = db.applications.filter((a) => a.studentId === student.id);
    const rows = db.drives.filter((d) => d.tenantId === student.tenantId).map((d) => {
      const company = findCompany(d.companyId);
      const elig = evaluateEligibility(student, d, req.tenant, skills, apps);
      const application = apps.find((a) => a.driveId === d.id);
      return {
        ...d, company: company ? { id: company.id, name: company.name, industry: company.industry, verifiedStatus: company.verifiedStatus } : null,
        requiredSkills: d.requiredSkills.map((r) => ({ ...r, name: findSkill(r.skillId)?.name })),
        eligibility: elig, applied: !!application, applicationStage: application?.currentStage || null,
      };
    });
    return res.json({ drives: rows });
  }
  if (role === 'recruiter') {
    const rows = db.drives.filter((d) => d.createdBy === req.user.id || (req.user.companyId && d.companyId === req.user.companyId)).map((d) => ({
      ...d,
      company: findCompany(d.companyId),
      college: findTenant(d.tenantId)?.name,
      requiredSkills: d.requiredSkills.map((r) => ({ ...r, name: findSkill(r.skillId)?.name })),
      applications: db.applications.filter((a) => a.driveId === d.id).length,
    }));
    return res.json({ drives: rows });
  }
  const rows = db.drives.filter((d) => d.tenantId === req.tenantId).map((d) => ({
    ...d,
    company: findCompany(d.companyId),
    requiredSkills: d.requiredSkills.map((r) => ({ ...r, name: findSkill(r.skillId)?.name })),
    applications: db.applications.filter((a) => a.driveId === d.id).length,
  }));
  res.json({ drives: rows });
});

api.post('/drives', authenticate, requireRole('recruiter', 'tpo'), requireActivePlan, (req, res) => {
  const body = req.body || {};
  if (!body.roleTitle || !body.ctc) return res.status(400).json({ error: 'Role title and CTC are required' });
  // A recruiter can only post for the company they belong to; a TPO for their college.
  if (req.user.role === 'recruiter' && req.user.companyId && body.companyId && body.companyId !== req.user.companyId) {
    return res.status(403).json({ error: 'A recruiter can only post drives for their own company' });
  }
  let companyId = req.user.role === 'recruiter' && req.user.companyId ? req.user.companyId : body.companyId;
  if (!companyId && req.user.role === 'recruiter') {
    return res.status(422).json({ error: 'Your recruiter account is not linked to a company yet' });
  }
  if (!companyId && body.companyName) {
    const company = { id: nextId('c'), name: body.companyName, industry: body.industry || 'Other', website: body.website || '', verifiedStatus: 'pending' };
    db.companies.push(company);
    companyId = company.id;
  }
  if (!findCompany(companyId)) return res.status(400).json({ error: 'Unknown company' });

  const targets = req.user.role === 'recruiter'
    ? (Array.isArray(body.targetTenantIds) && body.targetTenantIds.length ? body.targetTenantIds : [])
    : [req.tenantId];
  if (!targets.length) return res.status(400).json({ error: 'Pick at least one college' });

  const created = [];
  const groupId = body.groupId || nextId('grp');
  if (req.user.role === 'recruiter') {
    const blocked = targets.filter((tenantId) => linkOf(req.user.id, tenantId)?.status !== 'approved');
    if (blocked.length) {
      const names = blocked.map((id) => findTenant(id)?.name || id).join(', ');
      return res.status(403).json({ error: `That college has not approved you yet: ${names}` });
    }
  }
  for (const tenantId of targets) {
    const tenant = findTenant(tenantId);
    if (!tenant || tenant.status !== 'active') continue;
    const sub = db.subscriptions.find((s) => s.tenantId === tenantId && ['active', 'trial'].includes(s.status));
    const plan = sub ? findPlan(sub.planId) : null;
    const activeDrives = db.drives.filter((d) => d.tenantId === tenantId).length;
    if (plan && activeDrives >= plan.maxDrives) {
      return res.status(402).json({ error: `${tenant.name} has reached its ${plan.maxDrives} drive limit on the ${plan.name} plan` });
    }
    // IT, Software, Core Engineering, Finance and Sales / Operations always test
    // aptitude; the other categories leave that switch to the recruiter.
    const category = DRIVE_CATEGORIES.includes(body.category) ? body.category : 'Software';
    const requiresAptitude = aptitudeIsCompulsory(category) ? true : body.requiresAptitude !== false;
    const rawCutoff = body.minAptitude === null || body.minAptitude === undefined || String(body.minAptitude).trim() === ''
      ? null : Number(body.minAptitude);
    const minAptitude = rawCutoff !== null && Number.isFinite(rawCutoff) && rawCutoff > 0
      ? Math.min(100, Math.max(1, Math.round(rawCutoff))) : null;
    const drive = {
      id: nextId('drv'), tenantId, companyId, category, minAptitude,
      roleTitle: body.roleTitle, ctc: Number(body.ctc),
      // The job description the recruiter wrote. One text box, shared by every
      // college record created from this form.
      description: String(body.description || '').trim().slice(0, 2000),
      minCgpa: Number(body.minCgpa ?? tenant.settings.defaultMinCgpa),
      maxBacklogs: Number(body.maxBacklogs ?? tenant.settings.maxActiveBacklogs),
      allowedBranches: Array.isArray(body.allowedBranches) && body.allowedBranches.length ? body.allowedBranches : ['CSE', 'IT', 'ECE', 'MECH', 'DESIGN'],
      gradYear: Number(body.gradYear || 2027),
      requiredSkills: (body.requiredSkills || []).map((r) => ({ skillId: r.skillId, minScore: Number(r.minScore || 60) })),
      deadline: body.deadline || new Date(Date.now() + 21 * 86400000).toISOString(),
      status: 'open', seats: Number(body.seats || 2), createdBy: req.user.id, groupId, createdAt: new Date().toISOString(),
      requiresAptitude,
    };
    db.drives.push(drive);
    created.push(drive);
    audit({ tenantId, actorUserId: req.user.id, action: 'drive.posted', entityType: 'drive', entityId: drive.id, metadata: { role: drive.roleTitle, company: findCompany(companyId)?.name } });
    notifyDrivePosted(drive, tenantId);
  }
  if (!created.length) return res.status(400).json({ error: 'No active college matched the selection' });
  res.status(201).json({ drives: created });
});

api.patch('/drives/:id/aptitude', authenticate, requireRole('tpo', 'recruiter'), (req, res) => {
  const drive = findDrive(req.params.id);
  if (!drive) return res.status(404).json({ error: 'Drive not found' });
  const allowed = req.user.role === 'tpo'
    ? drive.tenantId === req.tenantId
    : (drive.createdBy === req.user.id || (req.user.companyId && drive.companyId === req.user.companyId));
  if (!allowed) return res.status(404).json({ error: 'Drive not found' });
  const wanted = req.body?.requiresAptitude !== false;
  if (!wanted && aptitudeIsCompulsory(drive.category)) {
    return res.status(409).json({ error: `Aptitude is compulsory for ${drive.category} drives, so it cannot be switched off.` });
  }
  if (wanted === (drive.requiresAptitude !== false)) return res.json({ drive });
  // Only before anyone has reached the aptitude stage: turning it off halfway would
  // strand candidates already sitting in that stage.
  const reached = db.applications.filter((a) => a.driveId === drive.id && ['aptitude', 'technical', 'hr', 'offer_extended', 'offer_accepted'].includes(a.currentStage));
  if (reached.length) {
    return res.status(409).json({ error: `${reached.length} candidate(s) have already reached the aptitude stage on this drive, so the test setting is locked.` });
  }
  drive.requiresAptitude = wanted;
  audit({ tenantId: drive.tenantId, actorUserId: req.user.id, action: 'drive.aptitude_changed', entityType: 'drive', entityId: drive.id, metadata: { requiresAptitude: wanted } });
  res.json({ drive });
});

api.patch('/drives/:id', authenticate, requireRole('recruiter', 'tpo'), (req, res) => {
  const drive = findDrive(req.params.id);
  if (!drive) return res.status(404).json({ error: 'Drive not found' });
  if (req.user.role === 'tpo' && drive.tenantId !== req.tenantId) return res.status(404).json({ error: 'Drive not found' });
  if (req.user.role === 'recruiter' && drive.createdBy !== req.user.id && drive.companyId !== req.user.companyId) return res.status(404).json({ error: 'Drive not found' });
  const status = req.body?.status;
  if (!['open', 'closed', 'draft'].includes(status)) return res.status(400).json({ error: 'Status must be open, closed or draft' });
  drive.status = status;
  audit({ tenantId: drive.tenantId, actorUserId: req.user.id, action: 'drive.status_changed', entityType: 'drive', entityId: drive.id, metadata: { status } });
  res.json({ drive });
});

api.post('/drives/:id/apply', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
  const student = findStudentByUser(req.user.id);
  const drive = findDrive(req.params.id);
  if (!drive || drive.tenantId !== student.tenantId) return res.status(404).json({ error: 'Drive not found' });
  const skills = db.studentSkills.filter((s) => s.studentId === student.id);
  const apps = db.applications.filter((a) => a.studentId === student.id);
  const elig = evaluateEligibility(student, drive, req.tenant, skills, apps);
  if (!elig.eligible) return res.status(422).json({ error: 'Not eligible for this drive', reasons: elig.reasons, checks: elig.checks });
  const application = {
    id: nextId('app'), tenantId: student.tenantId, driveId: drive.id, studentId: student.id,
    currentStage: 'applied', status: 'active', appliedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    offer: null, stageHistory: [{ from: null, to: 'applied', at: new Date().toISOString(), by: findUser(student.userId)?.name, byRole: 'student', byUserId: student.userId }],
  };
  db.applications.push(application);
  audit({ tenantId: student.tenantId, actorUserId: req.user.id, action: 'application.created', entityType: 'application', entityId: application.id, metadata: { drive: drive.roleTitle } });
  // The recruiter and the placement cell hear about every new application by mail.
  const appliedLine = `${req.user.name || 'A student'} applied for ${drive.roleTitle} at ${findCompany(drive.companyId)?.name || 'the company'}.`;
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = db.applications.filter((a) => a.driveId === drive.id && String(a.appliedAt).slice(0, 10) === today).length;
  const todayLine = `Aaj is drive pe ${todayCount} application${todayCount === 1 ? '' : 's'} hain.`;
  mailUser(drive.createdBy, `New application: ${drive.roleTitle}`, [
    appliedLine, todayLine, '', `Open the applicants list: ${appLink()}/recruiter/applicants`,
  ].join('\n'), 'application.received.recruiter', student.tenantId, 'applicationUpdates');
  mailTenantTpos(student.tenantId, `New application: ${drive.roleTitle}`, [
    appliedLine, todayLine, '', `Open the drive: ${appLink()}/tpo/drives`,
  ].join('\n'), 'application.received.tpo', 'applicationUpdates');
  notifyUser(drive.createdBy, { title: `New application: ${drive.roleTitle}`, body: `${appliedLine} ${todayLine}`, kind: 'application', link: '/recruiter/applicants', tenantId: student.tenantId });
  for (const tpo of db.users.filter((u) => u.tenantId === student.tenantId && u.role === 'tpo')) {
    notifyUser(tpo.id, { title: `New application: ${drive.roleTitle}`, body: `${appliedLine} ${todayLine}`, kind: 'application', link: '/tpo/drives', tenantId: student.tenantId });
  }
  res.status(201).json({ application: applicationCard(application) });
});

api.get('/drives/:id/applications', authenticate, requireRole('recruiter', 'tpo'), (req, res) => {
  const drive = findDrive(req.params.id);
  if (!drive) return res.status(404).json({ error: 'Drive not found' });
  const allowed = req.user.role === 'tpo'
    ? drive.tenantId === req.tenantId
    : (drive.createdBy === req.user.id || drive.companyId === req.user.companyId);
  if (!allowed) return res.status(404).json({ error: 'Drive not found' });
  const { stage, skillId } = req.query;
  let rows = db.applications.filter((a) => a.driveId === drive.id).map(applicationCard);
  if (stage) rows = rows.filter((a) => a.currentStage === stage);
  if (skillId) rows = rows.filter((a) => a.verifiedSkills.some((s) => s.skillId === skillId));
  res.json({ drive: { ...drive, company: findCompany(drive.companyId) }, applications: rows });
});

// ---------------------------------------------------------------- applications
api.get('/applications', authenticate, requireRole('tpo', 'recruiter'), (req, res) => {
  let rows;
  let locked = [];
  if (req.user.role === 'tpo') {
    rows = db.applications.filter((a) => a.tenantId === req.tenantId);
  } else {
    const myDrives = db.drives.filter((d) => d.createdBy === req.user.id || (req.user.companyId && d.companyId === req.user.companyId));
    const open = new Set(myDrives.filter((d) => unlockedDrive(req.user.companyId, d.id)).map((d) => d.id));
    rows = db.applications.filter((a) => open.has(a.driveId));
    // A drive whose shortlist is not unlocked yet is reported as a count, never as rows.
    locked = myDrives
      .filter((d) => !open.has(d.id))
      .map((d) => ({
        driveId: d.id, roleTitle: d.roleTitle, college: findTenant(d.tenantId)?.name || '',
        candidates: db.applications.filter((a) => a.driveId === d.id).length,
      }))
      .filter((d) => d.candidates > 0);
  }
  const { stage } = req.query;
  let cards = rows.map(applicationCard);
  if (stage) cards = cards.filter((a) => a.currentStage === stage);
  res.json({ applications: cards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), locked });
});

api.get('/applications/me', authenticate, requireRole('student'), (req, res) => {
  const student = findStudentByUser(req.user.id);
  res.json({ applications: db.applications.filter((a) => a.studentId === student.id).map(applicationCard).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
});

// ---------------------------------------------------------------- stage moves
/** True when this user may act on the application: the TPO's own college, or the
 *  recruiter's own drive. Every endpoint that touches one application uses this. */
function canReachApplication(req, app) {
  if (req.user.role === 'tpo') return app.tenantId === req.tenantId;
  const drive = findDrive(app.driveId);
  return !!(drive && (drive.createdBy === req.user.id || (req.user.companyId && drive.companyId === req.user.companyId)));
}

/**
 * One stage move with every rule the single-candidate path enforces: a legal next
 * stage, the aptitude gate, and the offer credit charge. The single move and the
 * bulk shortlist both call this, so the two can never drift apart.
 * Returns { ok: true, card } or { ok: false, status, body }.
 */
function moveApplication(req, app, to) {
  const drive = findDrive(app.driveId);
  if (!to) return { ok: false, status: 400, body: { error: 'Target stage is required' } };
  if (!nextStagesFor(app).includes(to)) {
    return { ok: false, status: 422, body: { error: `Cannot move from ${STAGE_LABELS[app.currentStage]} to ${STAGE_LABELS[to] || to}`, nextStages: nextStagesFor(app) } };
  }
  if (app.currentStage === 'aptitude' && to !== 'rejected') {
    const gate = aptitudeGate(app);
    if (gate && !gate.passed) {
      const who = applicationCard(app).student?.name || 'This student';
      return { ok: false, status: 422, body: {
        error: gate.attempted
          ? `${who} scored ${gate.bestScore}% on the ${gate.skillName} test and needs ${gate.passMark}% to leave the aptitude stage.`
          : `${who} has not taken the ${gate.skillName} aptitude test yet. It is required to leave this stage.`,
        gate: 'aptitude', aptitude: gate,
      } };
    }
  }
  // An offer costs the recruiter two credits; the charge happens only once every
  // other check has passed, so a refused move never takes credits.
  if (to === 'offer_extended' && req.user.role === 'recruiter') {
    const spend = moveCredits({ companyId: req.user.companyId, userId: req.user.id, delta: -CREDIT_COSTS.offer, kind: 'offer', note: `Offer extended: ${drive?.roleTitle || 'drive'} · ${applicationCard(app).student?.name || 'candidate'}` });
    if (!spend.ok) {
      return { ok: false, status: 402, body: {
        error: `Extending an offer costs ${CREDIT_COSTS.offer} credits and your balance is ${spend.balance}. Top up to continue.`,
        code: 'INSUFFICIENT_CREDITS', balance: spend.balance, cost: CREDIT_COSTS.offer,
      } };
    }
  }
  const from = app.currentStage;
  app.currentStage = to;
  app.status = to === 'rejected' ? 'rejected' : to === 'offer_accepted' ? 'accepted' : 'active';
  app.updatedAt = new Date().toISOString();
  if (to === 'offer_extended') {
    app.offer = { ctc: drive?.ctc || 0, extendedAt: app.updatedAt, respondedAt: null, accepted: null };
  }
  app.stageHistory.push({ from, to, at: app.updatedAt, by: req.user.name, byRole: req.user.role, byUserId: req.user.id });
  audit({ tenantId: app.tenantId, actorUserId: req.user.id, action: 'application.stage_changed', entityType: 'application', entityId: app.id, metadata: { from, to, student: applicationCard(app).student?.name } });
  notifyStageChange(app, from, to);
  return { ok: true, card: applicationCard(app) };
}

api.patch('/applications/:id/stage', authenticate, requireRole('tpo', 'recruiter'), (req, res) => {
  const app = findApplication(req.params.id);
  if (!app) return res.status(404).json({ error: 'Application not found' });
  if (!canReachApplication(req, app)) return res.status(404).json({ error: 'Application not found' });
  const result = moveApplication(req, app, req.body?.to);
  if (!result.ok) return res.status(result.status).json(result.body);
  res.json({ application: result.card });
});

// ---------------------------------------------------------------- a candidate withdrawing
// Before an offer is on the table a student can take themselves out of a drive. The row
// stays in the college's pipeline, marked withdrawn, so the officer keeps the history and
// the recruiter hears about it. Nothing is deleted.
const WITHDRAWABLE = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr'];

api.post('/applications/:id/withdraw', authenticate, requireRole('student'), (req, res) => {
  const student = findStudentByUser(req.user.id);
  const app = findApplication(req.params.id);
  if (!student || !app || app.studentId !== student.id) return res.status(404).json({ error: 'Application not found' });
  if (app.withdrawn) return res.status(409).json({ error: 'You have already withdrawn this application.' });
  if (app.currentStage === 'offer_accepted') return res.status(409).json({ error: 'You have accepted the offer, so this application cannot be withdrawn.' });
  if (!WITHDRAWABLE.includes(app.currentStage)) {
    return res.status(409).json({
      error: app.currentStage === 'rejected'
        ? 'This application is already closed.'
        : 'An offer has been extended. Decline the offer instead of withdrawing.',
    });
  }
  const drive = findDrive(app.driveId);
  const from = app.currentStage;
  const now = new Date().toISOString();
  app.withdrawn = true;
  app.withdrawnAt = now;
  app.currentStage = 'rejected';
  app.status = 'withdrawn';
  app.updatedAt = now;
  app.stageHistory = Array.isArray(app.stageHistory) ? app.stageHistory : [];
  app.stageHistory.push({
    from, to: 'rejected', at: now, by: req.user.name || 'Student', byRole: 'student',
    byUserId: req.user.id, note: 'Withdrawn by the student', withdrawn: true,
  });
  audit({ tenantId: app.tenantId, actorUserId: req.user.id, action: 'application.withdrawn', entityType: 'application', entityId: app.id, metadata: { from, drive: drive?.roleTitle || '' } });
  const recruiter = drive?.createdBy ? findUser(drive.createdBy) : null;
  if (recruiter) {
    notifyUser(recruiter.id, {
      title: 'Candidate withdrew',
      body: `${req.user.name || 'A candidate'} withdrew from ${drive?.roleTitle || 'a drive'}.`,
      kind: 'application', link: '/recruiter/applicants', tenantId: app.tenantId,
    });
  }
  for (const tpo of db.users.filter((u) => u.tenantId === app.tenantId && u.role === 'tpo')) {
    notifyUser(tpo.id, {
      title: 'Candidate withdrew',
      body: `${req.user.name || 'A candidate'} withdrew from ${drive?.roleTitle || 'a drive'}.`,
      kind: 'application', link: '/tpo/pipeline', tenantId: app.tenantId,
    });
  }
  res.json({ application: applicationCard(app) });
});

// Bulk shortlist (or any bulk move): each candidate goes through exactly the same
// rules as a single move, and any candidate the server refuses is reported back
// by name rather than dropped.
api.post('/applications/bulk-stage', authenticate, requireRole('tpo', 'recruiter'), (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((id) => typeof id === 'string') : [];
  const to = req.body?.to;
  if (!ids.length) return res.status(400).json({ error: 'Select at least one candidate.' });
  if (ids.length > 200) return res.status(400).json({ error: 'Select at most 200 candidates at once.' });
  if (!to) return res.status(400).json({ error: 'Target stage is required' });
  const moved = [];
  const refused = [];
  for (const id of ids) {
    const app = findApplication(id);
    if (!app || !canReachApplication(req, app)) {
      refused.push({ id, name: '', reason: 'This application is not on one of your drives.' });
      continue;
    }
    const card = applicationCard(app);
    const result = moveApplication(req, app, to);
    if (result.ok) moved.push({ id: app.id, name: card.student?.name || '', rollNo: card.student?.rollNo || '' });
    else refused.push({ id: app.id, name: card.student?.name || '', rollNo: card.student?.rollNo || '', reason: result.body?.error || 'Refused by the server.' });
  }
  res.json({ moved, refused, movedCount: moved.length, refusedCount: refused.length, stage: to, stageLabel: STAGE_LABELS[to] || to });
});

// ---------------------------------------------------------------- resume bundle
const readResumeBytes = (file) => {
  try { return readFileSync(file); } catch { return null; }
};

// One click, one ZIP of the selected candidates' resumes, built from the copy of
// each PDF the server already keeps. Nothing is fetched from Cloudinary: the
// bundle works even when that CDN is blocked.
api.post('/recruiter/resumes/zip', authenticate, requireRole('recruiter'), (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((id) => typeof id === 'string') : [];
  if (!ids.length) return res.status(400).json({ error: 'Select at least one candidate.' });
  if (ids.length > 100) return res.status(400).json({ error: 'Select at most 100 candidates for one download.' });

  const included = [];
  const missing = [];
  const used = new Set();
  for (const id of ids) {
    const app = findApplication(id);
    if (!app || !canReachApplication(req, app)) {
      missing.push({ name: '', rollNo: '', drive: '', reason: 'not one of your applications' });
      continue;
    }
    const card = applicationCard(app);
    const student = findStudent(app.studentId);
    const name = card.student?.name || 'Candidate';
    const rollNo = card.student?.rollNo || '';
    const drive = card.drive?.roleTitle || '';
    const asset = student?.resume || null;
    const file = asset ? cachedResumePath(asset) : null;
    if (!file) {
      missing.push({ name, rollNo, drive, reason: asset ? 'the stored file is not on this server' : 'no resume uploaded' });
      continue;
    }
    let entryName = `${rollNo ? rollNo + '-' : ''}${name}`.replace(/[\\/:*?"<>|]/g, '-').trim() || 'candidate';
    if (!entryName.toLowerCase().endsWith('.pdf')) entryName += '.pdf';
    let unique = entryName;
    let n = 2;
    while (used.has(unique.toLowerCase())) {
      unique = entryName.replace(/\.pdf$/i, `-${n}.pdf`);
      n += 1;
    }
    used.add(unique.toLowerCase());
    included.push({ entryName: unique, file, name, rollNo, drive });
  }

  if (!included.length) {
    return res.status(404).json({ error: 'None of the selected candidates has a resume on this server, so there is nothing to download.', missing });
  }

  const lines = [
    `Resume bundle for ${req.user.companyId ? (findCompany(req.user.companyId)?.name || 'your company') : 'your drives'}`,
    `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    `${included.length} resume${included.length === 1 ? '' : 's'} in this archive, ${missing.length} selected candidate${missing.length === 1 ? '' : 's'} without one.`,
    '',
    'Included',
    ...included.map((row, i) => `${i + 1}. ${row.rollNo ? row.rollNo + ' - ' : ''}${row.name}${row.drive ? ` (${row.drive})` : ''} -> ${row.entryName}`),
  ];
  if (missing.length) {
    lines.push('', 'Not included');
    missing.forEach((row, i) => {
      lines.push(`${i + 1}. ${row.rollNo ? row.rollNo + ' - ' : ''}${row.name || 'unknown candidate'}${row.drive ? ` (${row.drive})` : ''}: ${row.reason}`);
    });
  }
  lines.push('');

  const entries = included.map((row) => ({ name: row.entryName, data: readResumeBytes(row.file) }))
    .filter((entry) => entry.data && entry.data.length);
  const dropped = included.length - entries.length;
  const payload = createZip([...entries, { name: 'index.txt', data: Buffer.from(lines.join('\n'), 'utf8') }]);

  audit({
    tenantId: null, actorUserId: req.user.id, action: 'resumes.bundle_downloaded', entityType: 'company',
    entityId: req.user.companyId || req.user.id,
    metadata: { included: entries.length, missing: missing.length + dropped, candidates: ids.length },
  });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="resumes-${new Date().toISOString().slice(0, 10)}.zip"`);
  res.setHeader('X-Zip-Included', String(entries.length));
  res.setHeader('X-Zip-Missing', String(missing.length + dropped));
  res.setHeader('X-Zip-Skipped', JSON.stringify(missing.map((m) => m.name || 'unknown candidate').slice(0, 20)));
  res.send(payload);
});

api.post('/applications/:id/rounds', authenticate, requireRole('tpo', 'recruiter'), (req, res) => {
  const app = findApplication(req.params.id);
  if (!app) return res.status(404).json({ error: 'Application not found' });
  const drive = findDrive(app.driveId);
  const allowed = req.user.role === 'tpo'
    ? app.tenantId === req.tenantId
    : (drive && (drive.createdBy === req.user.id || (req.user.companyId && drive.companyId === req.user.companyId)));
  if (!allowed) return res.status(404).json({ error: 'Application not found' });
  const body = req.body || {};
  if (body.roundId) {
    const round = db.rounds.find((r) => r.id === body.roundId && r.applicationId === app.id);
    if (!round) return res.status(404).json({ error: 'Round not found' });
    if (body.score != null) round.score = Number(body.score);
    if (body.feedback != null) round.feedback = String(body.feedback);
    if (body.result) {
      if (!['pass', 'fail', 'pending'].includes(body.result)) return res.status(400).json({ error: 'Result must be pass, fail or pending' });
      round.result = body.result;
    }
    if (body.scheduledAt) round.scheduledAt = body.scheduledAt;
    audit({ tenantId: app.tenantId, actorUserId: req.user.id, action: 'round.scorecard_submitted', entityType: 'interview_round', entityId: round.id, metadata: { score: round.score, result: round.result } });
    return res.json({ round });
  }
  if (!body.scheduledAt) return res.status(400).json({ error: 'Interview date and time are required' });

  // Clash detection: a candidate cannot sit two interviews at once, and neither
  // can the recruiter. The save is still allowed, but only with an explicit override.
  const when = new Date(body.scheduledAt).getTime();
  if (!Number.isFinite(when)) return res.status(422).json({ error: 'That interview time is not a valid date' });
  const WINDOW_MS = 60 * 60 * 1000;
  const clashOf = (otherApplicationId) => {
    const other = findApplication(otherApplicationId);
    if (!other) return null;
    const otherDrive = findDrive(other.driveId);
    const student = findStudent(other.studentId);
    const user = student ? findUser(student.userId) : null;
    return {
      applicationId: other.id,
      studentName: user?.name || 'a candidate',
      company: otherDrive ? findCompany(otherDrive.companyId)?.name || 'another company' : 'another company',
      role: otherDrive?.roleTitle || 'another drive',
      scheduledAt: null,
    };
  };
  const clashes = [];
  for (const round of db.rounds) {
    const at = new Date(round.scheduledAt).getTime();
    if (!Number.isFinite(at) || Math.abs(at - when) > WINDOW_MS) continue;
    if (round.applicationId === app.id) continue;
    const other = findApplication(round.applicationId);
    if (!other) continue;
    const otherDrive = findDrive(other.driveId);
    if (other.studentId === app.studentId) {
      const info = clashOf(other.id);
      clashes.push({ kind: 'student', ...info, scheduledAt: round.scheduledAt });
    }
    if (otherDrive && (otherDrive.createdBy === req.user.id || (req.user.companyId && otherDrive.companyId === req.user.companyId))) {
      const info = clashOf(other.id);
      clashes.push({ kind: 'interviewer', ...info, scheduledAt: round.scheduledAt });
    }
  }
  if (clashes.length && !body.override) {
    return res.status(409).json({
      error: 'That slot clashes with another interview',
      requiresOverride: true,
      clashes,
    });
  }
  const round = {
    id: nextId('rnd'), tenantId: app.tenantId, applicationId: app.id,
    stageName: body.stageName || app.currentStage, scheduledAt: body.scheduledAt,
    interviewerName: body.interviewerName || req.user.name, score: null, feedback: '', result: 'pending',
    mode: body.mode || 'video', slots: Array.isArray(body.slots) ? body.slots : [],
  };
  db.rounds.push(round);
  audit({
    tenantId: app.tenantId, actorUserId: req.user.id,
    action: clashes.length ? 'round.scheduled_with_clash' : 'round.scheduled',
    entityType: 'interview_round', entityId: round.id,
    metadata: { stage: round.stageName, at: round.scheduledAt, clashes: clashes.map((c) => ({ kind: c.kind, applicationId: c.applicationId, at: c.scheduledAt })) },
  });
  notifyRoundScheduled(app, round);
  res.status(201).json({ round });
});

api.patch('/applications/:id/offer-response', authenticate, requireRole('student'), (req, res) => {
  const app = findApplication(req.params.id);
  const student = findStudentByUser(req.user.id);
  if (!app || app.studentId !== student.id) return res.status(404).json({ error: 'Application not found' });
  if (app.currentStage !== 'offer_extended' || !app.offer) return res.status(422).json({ error: 'No offer is pending on this application' });
  const accept = !!req.body?.accept;
  app.offer.accepted = accept;
  app.offer.respondedAt = new Date().toISOString();
  app.currentStage = accept ? 'offer_accepted' : 'rejected';
  app.status = accept ? 'accepted' : 'rejected';
  app.updatedAt = app.offer.respondedAt;
  app.stageHistory.push({ from: 'offer_extended', to: app.currentStage, at: app.updatedAt, by: req.user.name, byRole: req.user.role, byUserId: req.user.id });
  audit({ tenantId: app.tenantId, actorUserId: req.user.id, action: accept ? 'offer.accepted' : 'offer.declined', entityType: 'application', entityId: app.id, metadata: { ctc: app.offer.ctc } });
  notifyOfferResponse(app, accept);
  res.json({ application: applicationCard(app) });
});

// ---------------------------------------------------------------- stage timeline
// One chronological record for an application: every stage move with who made it
// and their role, the rounds booked, and the audited actions on that application.
api.get('/applications/:id/timeline', authenticate, requireRole('tpo', 'recruiter', 'student'), (req, res) => {
  const app = findApplication(req.params.id);
  if (!app) return res.status(404).json({ error: 'Application not found' });
  const drive = findDrive(app.driveId);
  if (req.user.role === 'tpo' && app.tenantId !== req.tenantId) return res.status(404).json({ error: 'Application not found' });
  if (req.user.role === 'recruiter' && !(drive && (drive.createdBy === req.user.id || (req.user.companyId && drive.companyId === req.user.companyId)))) {
    return res.status(404).json({ error: 'Application not found' });
  }
  if (req.user.role === 'student' && findStudentByUser(req.user.id)?.id !== app.studentId) {
    return res.status(404).json({ error: 'Application not found' });
  }
  const events = [];
  for (const row of app.stageHistory || []) {
    events.push({
      at: row.at, kind: 'stage', from: row.from, to: row.to,
      fromLabel: row.from ? STAGE_LABELS[row.from] || row.from : null,
      toLabel: STAGE_LABELS[row.to] || row.to,
      by: row.by || 'system', role: row.byRole || 'system',
    });
  }
  for (const round of db.rounds.filter((r) => r.applicationId === app.id)) {
    events.push({
      at: round.scheduledAt, kind: 'round', label: STAGE_LABELS[round.stageName] || round.stageName,
      by: round.interviewerName || 'placement cell', role: 'interviewer', result: round.result || 'pending',
    });
  }
  for (const log of db.auditLogs.filter((a) => a.entityId === app.id)) {
    events.push({ at: log.createdAt, kind: 'audit', label: log.action, by: log.actorName, role: log.actorRole || 'system' });
  }
  events.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  res.json({
    application: applicationCard(app),
    timeline: events,
    student: findUser(findStudent(app.studentId)?.userId)?.name || 'Unknown student',
    company: drive ? findCompany(drive.companyId)?.name : null,
  });
});

// ---------------------------------------------------------------- mentors and bookings
// Sessions are paid, but the escrow is simulated end to end. Nothing is charged.
api.get('/mentors', authenticate, (req, res) => {
  settleDue();
  res.json({
    mentors: db.mentors.filter((m) => m.status === 'active').map(mentorCard),
    simulated: true, commissionPct: COMMISSION_PCT, graceMinutes: GRACE_MINUTES,
  });
});

api.get('/mentors/me', authenticate, requireRole('mentor'), (req, res) => {
  settleDue();
  const mentor = findMentorByUser(req.user.id);
  if (!mentor) return res.status(404).json({ error: 'Mentor profile not found' });
  const bookings = db.bookings.filter((b) => b.mentorId === mentor.id).map(bookingCard)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  res.json({
    mentor: mentorCard(mentor), bookings,
    payouts: {
      balance: mentor.payoutBalance || 0,
      released: bookings.filter((b) => b.status === 'RELEASED').reduce((sum, b) => sum + (b.payout || 0), 0),
      simulated: true, commissionPct: COMMISSION_PCT,
    },
  });
});

// What a mentor can change about their own listing: the areas they teach and what a
// session costs. Rating, sessions taken and payouts are the platform's numbers.
api.patch('/mentor/profile', authenticate, requireRole('mentor'), (req, res) => {
  const mentor = findMentorByUser(req.user.id);
  if (!mentor) return res.status(404).json({ error: 'Mentor profile not found' });
  const body = req.body || {};

  let expertise = mentor.expertise || [];
  if (body.expertise !== undefined) {
    const list = (Array.isArray(body.expertise) ? body.expertise : String(body.expertise).split(','))
      .map((value) => String(value).trim()).filter(Boolean);
    if (!list.length) return res.status(422).json({ error: 'Keep at least one area of expertise.' });
    if (list.length > 8) return res.status(422).json({ error: 'Keep expertise to 8 items or fewer.' });
    const tooLong = list.find((value) => value.length > 40);
    if (tooLong) return res.status(422).json({ error: 'Each area of expertise must be 40 characters or fewer.' });
    expertise = list.filter((value, index) => list.findIndex((other) => other.toLowerCase() === value.toLowerCase()) === index);
  }

  let rate = mentor.ratePerSession;
  if (body.ratePerSession !== undefined) {
    const value = Number(body.ratePerSession);
    if (!Number.isInteger(value) || value < 100 || value > 100000) {
      return res.status(422).json({ error: 'Session rate must be a whole number between 100 and 100000.' });
    }
    rate = value;
  }

  const before = { expertise: mentor.expertise, ratePerSession: mentor.ratePerSession };
  mentor.expertise = expertise;
  mentor.ratePerSession = rate;
  audit({
    tenantId: null, actorUserId: req.user.id, action: 'mentor.profile_updated', entityType: 'mentor', entityId: mentor.id,
    metadata: { before: { expertise: before.expertise, ratePerSession: before.ratePerSession }, after: { expertise, ratePerSession: rate } },
  });
  res.json({ mentor: mentorCard(mentor) });
});

api.post('/mentors/me/slots', authenticate, requireRole('mentor'), (req, res) => {
  const mentor = findMentorByUser(req.user.id);
  if (!mentor) return res.status(404).json({ error: 'Mentor profile not found' });
  const startsAt = req.body?.startsAt;
  const minutes = Number(req.body?.minutes || 45);
  if (!startsAt || !Number.isFinite(new Date(startsAt).getTime())) return res.status(422).json({ error: 'Pick a date and time for the slot' });
  if (new Date(startsAt).getTime() < Date.now()) return res.status(422).json({ error: 'That time is in the past' });
  const slot = { id: `${mentor.id}-${nextId('slot')}`, startsAt: new Date(startsAt).toISOString(), minutes: Math.max(15, Math.min(120, minutes)) };
  mentor.slots.push(slot);
  audit({ tenantId: null, actorUserId: req.user.id, action: 'mentor.slot_added', entityType: 'mentor', entityId: mentor.id, metadata: { startsAt: slot.startsAt } });
  res.status(201).json({ slot, mentor: mentorCard(mentor) });
});

api.post('/mentors/bookings', authenticate, requireRole('student'), (req, res) => {
  const mentor = findMentor(String(req.body?.mentorId || ''));
  if (!mentor) return res.status(404).json({ error: 'Mentor not found' });
  const result = createBooking({ mentor, studentUser: req.user, slotId: String(req.body?.slotId || ''), note: req.body?.note });
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  // Both sides get the session by mail: the student as confirmation, the mentor as a booking.
  const when = new Date(result.booking.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const sessionLine = `Mentor session on ${when} (${result.booking.minutes} minutes), booking ${result.booking.id}.`;
  mailUser(result.booking.studentUserId, 'Mentor session booked', [
    sessionLine, '', `Your mentor is ${mentor.name || 'your mentor'}. Join from My mentors: ${appLink()}/student/mentors`,
  ].join('\n'), 'mentor.booking.student', req.tenant?.id ?? null, 'accountUpdates');
  const bookingPayment = recordPayment({
    userId: result.booking.studentUserId, kind: 'mentor_session',
    title: `Mentor session with ${mentor.name || 'your mentor'}`,
    detail: `${result.booking.minutes} minutes on ${when}`,
    amount: result.booking.amount, refId: result.booking.id,
    providerPaymentId: result.booking.paymentRef || '', method: result.booking.paymentRef?.startsWith('SIM-') ? 'simulated' : 'razorpay',
  });
  notifyUser(result.booking.studentUserId, { title: 'Mentor session booked', body: sessionLine, kind: 'mentor', link: '/student/mentors' });
  notifyUser(mentor.userId, { title: 'New mentor session booked', body: `${req.user.name || 'A student'} booked a session. ${sessionLine}`, kind: 'mentor', link: '/mentor' });
  mailUser(mentor.userId, 'New mentor session booked', [
    sessionLine, '', `${req.user.name || 'A student'} booked your slot. Join from your sessions page: ${appLink()}/mentor`,
  ].join('\n'), 'mentor.booking.mentor', req.tenant?.id ?? null, 'accountUpdates');
  res.status(201).json({ booking: bookingCard(result.booking), payment: paymentCard(bookingPayment), simulated: true });
});

api.get('/mentors/bookings', authenticate, (req, res) => {
  settleDue();
  if (req.user.role === 'mentor') {
    const mentor = findMentorByUser(req.user.id);
    if (!mentor) return res.status(404).json({ error: 'Mentor profile not found' });
    return res.json({ bookings: db.bookings.filter((b) => b.mentorId === mentor.id).map(bookingCard) });
  }
  res.json({ bookings: db.bookings.filter((b) => b.studentUserId === req.user.id).map(bookingCard) });
});

// ---------------------------------------------------------------- who the mentor is teaching
// A booked session is the one place a mentor needs to know who is coming: their branch,
// CGPA, verified skills and the resume they sent. Only a student they hold a booking with.
api.get('/mentors/bookings/:id/student', authenticate, requireRole('mentor'), (req, res) => {
  const mentor = findMentorByUser(req.user.id);
  const booking = findBooking(req.params.id);
  if (!mentor || !booking || booking.mentorId !== mentor.id) return res.status(404).json({ error: 'Booking not found' });
  const student = db.students.find((s) => s.userId === booking.studentUserId);
  if (!student) return res.status(404).json({ error: 'Student profile not found' });
  const card = studentCard(student);
  res.json({
    student: {
      id: card.id, name: card.name, email: card.email, rollNo: card.rollNo, branch: card.branch,
      gradYear: card.gradYear, cgpa: card.cgpa, backlogs: card.backlogs, headline: card.headline || '',
      phone: card.phone || '', readiness: card.readiness,
      college: findTenant(student.tenantId)?.name || '',
      skills: card.skills.filter((s) => s.badgeStatus === 'verified').map((s) => ({ name: s.skillName, score: s.score })),
      resume: card.resume,
    },
    booking: bookingCard(booking),
  });
});

// The student's side of a finished session: one rating, stored on the booking and averaged
// onto the mentor so the card students see carries it.
api.post('/mentors/bookings/:id/rate', authenticate, requireRole('student'), (req, res) => {
  const booking = findBooking(req.params.id);
  if (!booking || booking.studentUserId !== req.user.id) return res.status(404).json({ error: 'Booking not found' });
  if (booking.status !== 'RELEASED') return res.status(409).json({ error: 'You can rate a session once it is finished and the fee is released.' });
  if (booking.rating) return res.status(409).json({ error: 'You have already rated this session.' });
  const stars = Math.round(Number(req.body?.stars));
  if (!Number.isFinite(stars) || stars < 1 || stars > 5) return res.status(422).json({ error: 'Pick a rating from 1 to 5 stars' });
  const comment = String(req.body?.comment || '').trim().slice(0, 300);
  booking.rating = { stars, comment, at: new Date().toISOString(), byUserId: req.user.id };
  const mentor = findMentor(booking.mentorId);
  if (mentor) {
    const rated = db.bookings.filter((b) => b.mentorId === mentor.id && b.rating);
    mentor.rating = Math.round((rated.reduce((a, b) => a + b.rating.stars, 0) / rated.length) * 10) / 10;
    mentor.ratingsCount = rated.length;
  }
  audit({ tenantId: booking.tenantId, actorUserId: req.user.id, action: 'booking.rated', entityType: 'booking', entityId: booking.id, metadata: { stars, mentor: mentor?.id || null } });
  if (mentor) {
    notifyUser(mentor.userId, {
      title: `New ${stars}-star rating`,
      body: comment || `A student rated your session ${stars} out of 5.`,
      kind: 'mentor', link: '/mentor',
    });
  }
  res.json({ booking: bookingCard(booking), mentorRating: mentor?.rating ?? null, ratingsCount: mentor?.ratingsCount ?? 0 });
});

api.post('/mentors/bookings/:id/join', authenticate, requireRole('student', 'mentor'), (req, res) => {
  const booking = findBooking(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });
  const side = req.user.role === 'mentor' ? 'mentor' : 'student';
  if (side === 'mentor') {
    const mentor = findMentorByUser(req.user.id);
    if (!mentor || mentor.id !== booking.mentorId) return res.status(404).json({ error: 'Booking not found' });
  } else if (booking.studentUserId !== req.user.id) {
    return res.status(404).json({ error: 'Booking not found' });
  }
  const result = joinBooking(booking, side, req.user.id);
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  res.json({ booking: bookingCard(result.booking) });
});

// A mentor moving a booked session. Each move is kept on the booking, which is what
// the platform's activity panel counts: three in thirty days flags the account.
api.post('/mentors/bookings/:id/reschedule', authenticate, requireRole('mentor'), (req, res) => {
  const booking = findBooking(req.params.id);
  const mentor = findMentorByUser(req.user.id);
  if (!booking || !mentor || booking.mentorId !== mentor.id) return res.status(404).json({ error: 'Booking not found' });
  if (booking.status !== 'HELD') return res.status(409).json({ error: 'Only a session that is still coming up can be moved' });
  const startsAt = String(req.body?.startsAt || '');
  const when = new Date(startsAt);
  if (!startsAt || Number.isNaN(when.getTime())) return res.status(422).json({ error: 'Pick the new date and time' });
  if (when.getTime() < Date.now() + 15 * 60 * 1000) return res.status(422).json({ error: 'Pick a time at least 15 minutes from now' });
  const reason = clean(req.body?.reason).slice(0, 200);
  booking.reschedules = booking.reschedules || [];
  booking.reschedules.push({ at: new Date().toISOString(), from: booking.startsAt, to: when.toISOString(), reason, by: req.user.name });
  booking.startsAt = when.toISOString();
  audit({ tenantId: null, actorUserId: req.user.id, action: 'booking.rescheduled', entityType: 'booking', entityId: booking.id, metadata: { mentorUserId: req.user.id, to: booking.startsAt, reason } });
  notifyUser(booking.studentUserId, { title: 'Your mentor session moved', body: `${req.user.name} moved the session to ${when.toLocaleString('en-IN')}.`, kind: 'info', link: '/student/mentors' });
  res.json({ booking: { ...booking, rescheduleCount: booking.reschedules.length } });
});

api.post('/mentors/bookings/:id/cancel', authenticate, requireRole('student'), (req, res) => {
  const booking = findBooking(req.params.id);
  if (!booking || booking.studentUserId !== req.user.id) return res.status(404).json({ error: 'Booking not found' });
  const result = cancelBooking(booking, req.user.id);
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  const mentor = findMentor(booking.mentorId);
  if (mentor) {
    mailUser(mentor.userId, 'Mentor session cancelled', [
      `Booking ${booking.id} was cancelled by ${req.user.name || 'the student'}.`,
      '', `Your slots are on the mentoring page: ${appLink()}/mentor`,
    ].join('\n'), 'mentor.booking.cancelled.mentor', req.tenant?.id ?? null, 'accountUpdates');
  }
  res.json({ booking: bookingCard(result.booking) });
});

// ---------------------------------------------------------------- who hears about an action
// A suspend or block sends one private notice. By default that is the student who
// reported the account; the platform can name a different person (a grievance
// contact, say) and every action notice goes there instead. Notifications are stored
// per user and only ever returned to that user, so the notice has exactly one reader.
function platformSetting() {
  if (!db.platformSettings.length) db.platformSettings.push({ id: 'default', notifyUserId: null, updatedAt: null, updatedBy: null });
  return db.platformSettings[0];
}

function actionNoticeRecipient(fallbackUserId) {
  const setting = platformSetting();
  const designated = setting.notifyUserId ? findUser(setting.notifyUserId) : null;
  return designated || findUser(fallbackUserId);
}

api.get('/admin/notify-person', authenticate, requireRole('super_admin'), (_req, res) => {
  const setting = platformSetting();
  const user = setting.notifyUserId ? findUser(setting.notifyUserId) : null;
  res.json({
    userId: user ? user.id : null,
    name: user ? user.name : null,
    email: user ? user.email : null,
    role: user ? user.role : null,
    updatedAt: setting.updatedAt || null,
    updatedBy: setting.updatedBy || null,
  });
});

api.put('/admin/notify-person', authenticate, requireRole('super_admin'), (req, res) => {
  const setting = platformSetting();
  const userId = clean(req.body?.userId);
  if (!userId) {
    setting.notifyUserId = null;
    setting.updatedAt = new Date().toISOString();
    setting.updatedBy = req.user.name;
    audit({ tenantId: null, actorUserId: req.user.id, action: 'platform.notify_person_cleared', entityType: 'platform', entityId: 'default', metadata: {} });
    return res.json({ ok: true, userId: null, message: 'Action notices go to the student who reported the account.' });
  }
  const user = findUser(userId);
  if (!user) return res.status(404).json({ error: 'That account does not exist' });
  if (user.role === 'recruiter' || user.role === 'mentor') {
    return res.status(422).json({ error: 'Pick a person who is not a recruiter or a mentor: those are the accounts these notices are about' });
  }
  setting.notifyUserId = user.id;
  setting.updatedAt = new Date().toISOString();
  setting.updatedBy = req.user.name;
  audit({ tenantId: null, actorUserId: req.user.id, action: 'platform.notify_person_set', entityType: 'platform', entityId: 'default', metadata: { userId: user.id, name: user.name } });
  res.json({ ok: true, userId: user.id, name: user.name, message: `Action notices now go to ${user.name} only.` });
});

// ---------------------------------------------------------------- recruiter and mentor activity
// The platform watches the two roles that hold a student's outcome in their hands:
// a recruiter who asks for money after an offer, and a mentor who keeps moving a
// session a student already paid for. Everything here is counted from records that
// already exist (applications, bookings, tickets); nothing is stored twice.
const MODERATION_ACTIONS = { warn: 'warned', suspend: 'suspended', block: 'blocked' };

function ticketStats(userId) {
  const rows = db.tickets.filter((t) => t.targetUserId === userId);
  return {
    complaints: rows.length,
    moneyComplaints: rows.filter((t) => t.category === 'recruiter_money').length,
    openComplaints: rows.filter((t) => t.status !== 'resolved').length,
    reports: rows.map((t) => ({ id: t.id, subject: t.subject, status: t.status, category: t.category, createdAt: t.createdAt, raisedByName: t.raisedByName })),
  };
}

function recruiterActivity() {
  return db.users.filter((u) => u.role === 'recruiter').map((u) => {
    const company = u.companyId ? findCompany(u.companyId) : null;
    const driveIds = new Set(db.drives.filter((d) => d.companyId === u.companyId).map((d) => d.id));
    const apps = db.applications.filter((a) => driveIds.has(a.driveId));
    const offersSent = apps.filter((a) => (a.offer && a.offer.extendedAt) || ['offer_extended', 'offer_accepted'].includes(a.currentStage)).length;
    const offersAccepted = apps.filter((a) => a.currentStage === 'offer_accepted').length;
    const stats = ticketStats(u.id);
    const flags = [];
    if (stats.moneyComplaints >= 1) flags.push(`${stats.moneyComplaints} complaint${stats.moneyComplaints > 1 ? 's' : ''} of asking for money after an offer`);
    return {
      id: u.id, name: u.name, email: u.email, role: 'recruiter', status: u.status || 'active',
      company: company ? company.name : null, companyId: u.companyId || null,
      warnings: u.warnings || 0, warnedAt: u.warnedAt || null, moderationReason: u.moderationReason || null,
      offersSent, offersAccepted, drives: driveIds.size,
      ...stats, flags, flagged: flags.length > 0,
    };
  });
}

function mentorActivity() {
  const since = Date.now() - 30 * 86400000;
  return db.users.filter((u) => u.role === 'mentor').map((u) => {
    const mentor = findMentorByUser(u.id);
    const bookings = mentor ? db.bookings.filter((b) => b.mentorId === mentor.id) : [];
    const completed = bookings.filter((b) => b.status === 'RELEASED').length;
    const cancellations = bookings.filter((b) => b.status === 'CANCELLED').length;
    const noShows = bookings.filter((b) => b.status === 'AUTO_REFUNDED').length;
    const reschedules = bookings.reduce((n, b) => n + (b.reschedules || []).filter((r) => new Date(r.at).getTime() >= since).length, 0);
    const stats = ticketStats(u.id);
    const flags = [];
    if (reschedules >= 3) flags.push(`${reschedules} reschedules in the last 30 days`);
    if (stats.complaints >= 1) flags.push(`${stats.complaints} complaint${stats.complaints > 1 ? 's' : ''} from students`);
    return {
      id: u.id, name: u.name, email: u.email, role: 'mentor', status: u.status || 'active',
      mentorStatus: mentor ? mentor.status : 'pending', rate: mentor ? mentor.ratePerSession : null,
      warnings: u.warnings || 0, warnedAt: u.warnedAt || null, moderationReason: u.moderationReason || null,
      sessions: bookings.length, completed, cancellations, noShows, reschedules30: reschedules,
      ...stats, flags, flagged: flags.length > 0,
    };
  });
}

api.get('/admin/activity', authenticate, requireRole('super_admin'), (_req, res) => {
  const recruiters = recruiterActivity().sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.complaints - a.complaints);
  const mentors = mentorActivity().sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.reschedules30 - a.reschedules30);
  res.json({
    recruiters, mentors,
    flagged: [...recruiters, ...mentors].filter((r) => r.flagged),
    flaggedCount: [...recruiters, ...mentors].filter((r) => r.flagged).length,
    actions: Object.keys(MODERATION_ACTIONS),
  });
});

// Warn, suspend or block. A suspend or block takes effect on the next request the
// account makes: sign-in and every authenticated route already refuse a non-active
// user, so nothing else has to be invalidated.
api.post('/admin/moderation/:userId', authenticate, requireRole('super_admin'), (req, res) => {
  const user = findUser(req.params.userId);
  if (!user || !['recruiter', 'mentor'].includes(user.role)) return res.status(404).json({ error: 'That account is not a recruiter or a mentor' });
  const action = clean(req.body?.action);
  if (!MODERATION_ACTIONS[action]) return res.status(422).json({ error: 'Pick warn, suspend or block' });
  const statusBefore = user.status || 'active';
  const statusAfter = action === 'warn' ? statusBefore : action === 'suspend' ? 'suspended' : 'blocked';
  const note = clean(req.body?.note).slice(0, 300);
  const now = new Date().toISOString();
  if (action === 'warn') {
    user.warnings = (user.warnings || 0) + 1;
    user.warnedAt = now;
  } else {
    user.status = action === 'suspend' ? 'suspended' : 'blocked';
    user.blockedAt = now;
    // A blocked account is signed out everywhere at once.
    for (const [token, session] of db.sessions) if (session.userId === user.id) db.sessions.delete(token);
  }
  user.moderationReason = note || user.moderationReason || null;

  // Every report against this account records that the platform acted. The notice goes
  // to one private reader: the configured notify person, or the student who reported it.
  // It never goes to the recruiter or mentor the action is about.
  const affected = db.tickets.filter((t) => t.targetUserId === user.id);
  const alreadyApplied = statusBefore === statusAfter;
  const recipient = affected.length ? actionNoticeRecipient(affected[0].raisedByUserId) : null;
  const told = new Set();
  for (const t of affected) {
    t.actionTaken = { action, at: now, label: MODERATION_ACTIONS[action], by: req.user.name };
    ticketEvent(t, req.user, 'moderation', `Platform ${MODERATION_ACTIONS[action]} this account`);
    if (alreadyApplied || !recipient || recipient.id === user.id || told.has(recipient.id)) continue;
    told.add(recipient.id);
    notifyUser(recipient.id, {
      title: 'Action was taken on a reported account',
      body: 'The platform has acted on the account you reported. That is all we can share.',
      kind: 'info', link: `/support?ticket=${t.id}`, tenantId: t.tenantId,
    });
  }
  audit({ tenantId: null, actorUserId: req.user.id, action: `user.${MODERATION_ACTIONS[action]}`, entityType: 'user', entityId: user.id, metadata: { role: user.role, note, tickets: affected.length } });
  res.json({
    ok: true,
    user: { id: user.id, name: user.name, status: user.status || 'active', warnings: user.warnings || 0 },
    message: `${user.name} ${MODERATION_ACTIONS[action]}.${affected.length ? ` ${affected.length} report${affected.length > 1 ? 's' : ''} updated.` : ''}`,
  });
});

// ---------------------------------------------------------------- notifications
api.get('/notifications', authenticate, (req, res) => {
  const mine = db.notifications.filter((n) => n.userId === req.user.id);
  res.json({
    notifications: mine.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50),
    unread: mine.filter((n) => !n.readAt).length,
  });
});

api.post('/notifications/read', authenticate, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null;
  let changed = 0;
  for (const n of db.notifications) {
    if (n.userId !== req.user.id || n.readAt) continue;
    if (ids && !ids.includes(n.id)) continue;
    n.readAt = new Date().toISOString();
    changed += 1;
  }
  res.json({ ok: true, changed, unread: db.notifications.filter((n) => n.userId === req.user.id && !n.readAt).length });
});

// Clearing is not the same as reading: "mark read" keeps the row, these two remove it for
// good, and both come back with the fresh unread count so the badge never needs a reload.
api.delete('/notifications/:id', authenticate, (req, res) => {
  const at = db.notifications.findIndex((n) => n.id === req.params.id && n.userId === req.user.id);
  if (at < 0) return res.status(404).json({ error: 'That notification is already gone.' });
  db.notifications.splice(at, 1);
  res.json({ ok: true, removed: 1, unread: db.notifications.filter((n) => n.userId === req.user.id && !n.readAt).length });
});

api.delete('/notifications', authenticate, (req, res) => {
  let cleared = 0;
  for (let i = db.notifications.length - 1; i >= 0; i -= 1) {
    if (db.notifications[i].userId !== req.user.id) continue;
    db.notifications.splice(i, 1);
    cleared += 1;
  }
  res.json({ ok: true, cleared, unread: 0 });
});

// ---------------------------------------------------------------- payments and receipts
// A receipt is printed from one payment row. The list and the single read are both scoped to
// the caller, so one person's payment id can never open another person's slip.
const paymentCard = (p) => ({
  id: p.id, kind: p.kind, title: p.title, detail: p.detail, amount: p.amount, currency: p.currency,
  status: p.status, method: p.method, paidAt: p.createdAt,
  providerPaymentId: p.providerPaymentId, orderId: p.orderId, refId: p.refId,
});

api.get('/payments', authenticate, (req, res) => {
  const mine = db.payments
    .filter((p) => p.userId === req.user.id && p.status === 'paid')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ payments: mine.map(paymentCard), total: mine.reduce((sum, p) => sum + Number(p.amount || 0), 0) });
});

api.get('/payments/:id/receipt', authenticate, (req, res) => {
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment || payment.userId !== req.user.id) return res.status(404).json({ error: 'That receipt is not on this account.' });
  res.json({ receipt: receiptOf(payment) });
});

// ---------------------------------------------------------------- analytics
// ---------------------------------------------------------------- recruiter credits
// A recruiter's own company record. The name and website are theirs to correct; the
// industry, verification state and credit balance come from the platform.
const recruiterCompany = (company) => ({
  id: company.id, name: company.name, website: company.website || '',
  industry: company.industry || '', verifiedStatus: company.verifiedStatus || 'pending',
  credits: creditsOf(company.id),
});

api.get('/recruiter/profile', authenticate, requireRole('recruiter'), (req, res) => {
  const company = findCompany(req.user.companyId);
  if (!company) return res.status(404).json({ error: 'No company is attached to this account yet.' });
  res.json({ company: recruiterCompany(company), recruiter: publicUser(req.user) });
});

api.patch('/recruiter/profile', authenticate, requireRole('recruiter'), (req, res) => {
  const company = findCompany(req.user.companyId);
  if (!company) return res.status(404).json({ error: 'No company is attached to this account yet.' });
  const body = req.body || {};

  const name = String(body.name === undefined ? company.name : body.name).trim();
  if (name.length < 2 || name.length > 80) return res.status(422).json({ error: 'Company name must be 2 to 80 characters.' });

  // A bare domain and a full address both end up stored the same way.
  let website = company.website || '';
  if (body.website !== undefined) {
    website = String(body.website).trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    if (website && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(website)) {
      return res.status(422).json({ error: 'Website must look like company.com.' });
    }
  }

  const before = { name: company.name, website: company.website || '' };
  company.name = name;
  company.website = website;
  audit({
    tenantId: null, actorUserId: req.user.id, action: 'recruiter.profile_updated', entityType: 'company', entityId: company.id,
    metadata: { before, after: { name, website } },
  });
  res.json({ company: recruiterCompany(company) });
});

api.get('/recruiter/credits', authenticate, requireRole('recruiter'), (req, res) => {
  const companyId = req.user.companyId;
  const company = findCompany(companyId);
  const myDrives = db.drives.filter((d) => d.createdBy === req.user.id || (companyId && d.companyId === companyId));
  res.json({
    balance: creditsOf(companyId),
    perCredit: CREDIT_PRICE,
    costs: CREDIT_COSTS,
    packs: CREDIT_PACKS,
    simulated: true,
    company: company ? { id: company.id, name: company.name } : null,
    drives: myDrives.map((d) => ({
      id: d.id, roleTitle: d.roleTitle, status: d.status,
      company: findCompany(d.companyId)?.name || '',
      college: findTenant(d.tenantId)?.name || '',
      candidates: db.applications.filter((a) => a.driveId === d.id).length,
      unlocked: unlockedDrive(companyId, d.id),
    })).sort((a, b) => Number(a.unlocked) - Number(b.unlocked) || a.roleTitle.localeCompare(b.roleTitle)),
    ledger: db.creditLedger.filter((e) => e.companyId === companyId).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20),
  });
});

api.post('/recruiter/credits/unlock', authenticate, requireRole('recruiter'), (req, res) => {
  const drive = findDrive(String(req.body?.driveId || ''));
  if (!drive) return res.status(404).json({ error: 'Drive not found' });
  if (!(drive.createdBy === req.user.id || (req.user.companyId && drive.companyId === req.user.companyId))) return res.status(404).json({ error: 'Drive not found' });
  if (unlockedDrive(req.user.companyId, drive.id)) return res.status(409).json({ error: 'That shortlist is already unlocked' });
  const spend = moveCredits({ companyId: req.user.companyId, userId: req.user.id, delta: -CREDIT_COSTS.shortlistUnlock, kind: 'shortlist_unlock', note: `Shortlist unlocked: ${drive.roleTitle}` });
  if (!spend.ok) {
    return res.status(402).json({
      error: `Unlocking a shortlist costs ${CREDIT_COSTS.shortlistUnlock} credit and your balance is ${spend.balance}. Top up to continue.`,
      code: 'INSUFFICIENT_CREDITS', balance: spend.balance, cost: CREDIT_COSTS.shortlistUnlock,
    });
  }
  db.creditUnlocks.push({ id: nextId('cu'), companyId: req.user.companyId, driveId: drive.id, userId: req.user.id, at: new Date().toISOString() });
  res.json({ balance: spend.balance, entry: spend.entry, unlockedDriveIds: db.creditUnlocks.filter((u) => u.companyId === req.user.companyId).map((u) => u.driveId) });
});

api.post('/recruiter/credits/topup', authenticate, requireRole('recruiter'), (req, res) => {
  const pack = CREDIT_PACKS.find((p) => p.id === String(req.body?.packId || ''));
  if (!pack) return res.status(422).json({ error: 'Pick a top-up pack' });
  const spend = moveCredits({ companyId: req.user.companyId, userId: req.user.id, delta: pack.credits, kind: 'topup', note: `Top-up: ${pack.label} (₹${pack.price.toLocaleString('en-IN')}, simulated)` });
  if (!spend.ok) return res.status(409).json({ error: 'This account has no company attached' });
  const topupPayment = recordPayment({
    userId: req.user.id, kind: 'recruiter_credits',
    title: `Credit top-up: ${pack.label}`,
    detail: `${pack.credits} hiring credits added to the balance`,
    amount: pack.price, refId: spend.entry?.id || '',
  });
  res.json({ balance: spend.balance, entry: spend.entry, payment: paymentCard(topupPayment), simulated: true, message: `${pack.credits} credits added. Simulated: no money moved.` });
});

api.get('/analytics/overview', authenticate, requireRole('tpo'), (req, res) => {
  res.json(analyticsOverview(req.tenantId));
});

api.get('/analytics/export', authenticate, requireRole('tpo'), (req, res) => {
  const format = String(req.query.format || 'csv').toLowerCase();
  if (format !== 'csv') return res.status(400).json({ error: 'Only csv export is available in this build' });
  const csv = placementCsv(req.tenantId);
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'analytics.exported', entityType: 'report', entityId: req.tenantId, metadata: { format: 'csv', rows: csv.split('\n').length - 1 } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="placement-report-${req.tenantId}.csv"`);
  res.send(csv);
});

// The accreditation report: one CSV with clearly separated sections, computed from
// the college's own students, drives and applications. Numbers only, no estimates.
api.get('/analytics/naac-export', authenticate, requireRole('tpo'), (req, res) => {
  const report = naacReport(req.tenantId);
  audit({ tenantId: req.tenantId, actorUserId: req.user.id, action: 'analytics.naac_exported', entityType: 'report', entityId: req.tenantId, metadata: { rows: report.rows, year: report.academicYear } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
  res.send(report.csv);
});

api.get('/audit-logs', authenticate, requireRole('tpo', 'super_admin'), (req, res) => {
  const rows = req.user.role === 'super_admin'
    ? db.auditLogs
    : db.auditLogs.filter((a) => a.tenantId === req.tenantId);
  res.json({ logs: rows.slice(-60).reverse() });
});

// ---------------------------------------------------------------- recruiter
api.get('/recruiter/overview', authenticate, requireRole('recruiter'), (req, res) => {
  const myDrives = db.drives.filter((d) => d.createdBy === req.user.id || (req.user.companyId && d.companyId === req.user.companyId));
  const ids = new Set(myDrives.map((d) => d.id));
  const apps = db.applications.filter((a) => ids.has(a.driveId));
  res.json({
    totals: {
      drives: myDrives.length,
      colleges: new Set(myDrives.map((d) => d.tenantId)).size,
      applicants: apps.length,
      inPipeline: apps.filter((a) => !['offer_accepted', 'rejected'].includes(a.currentStage)).length,
      offers: apps.filter((a) => ['offer_extended', 'offer_accepted'].includes(a.currentStage)).length,
      accepted: apps.filter((a) => a.currentStage === 'offer_accepted').length,
    },
    byStage: STAGES.concat('rejected').map((stage) => ({ stage, label: STAGE_LABELS[stage], count: apps.filter((a) => a.currentStage === stage).length })),
    drives: myDrives.map((d) => ({ ...d, college: findTenant(d.tenantId)?.name, company: findCompany(d.companyId)?.name, applicants: db.applications.filter((a) => a.driveId === d.id).length })),
  });
});

// ---------------------------------------------------------------- motivation
// One card per role: what this person has already done here, and the next step that is
// actually reachable. Every number is read from the store; a milestone the store cannot
// measure is left out rather than faked.
api.get('/motivation', authenticate, (req, res) => {
  const user = req.user;
  const milestones = [];
  const add = (id, label, done, detail) => milestones.push({ id, label, done: !!done, detail: detail || '' });
  let headline = '';
  let line = '';

  if (user.role === 'student') {
    const student = db.students.find((s) => s.userId === user.id);
    if (!student) return res.status(404).json({ error: 'Student record not found' });
    const skills = db.studentSkills.filter((s) => s.studentId === student.id);
    const ready = readiness(student, skills);
    const verified = skills.filter((s) => s.badgeStatus === 'verified').length;
    const apps = db.applications.filter((a) => a.studentId === student.id && !a.withdrawn);
    const offers = apps.filter((a) => ['offer_extended', 'offer_accepted'].includes(a.currentStage));
    const aptitude = student.generalAptitude?.score ?? null;
    add('profile', 'Profile complete', ready.profileCompleteness >= 100, `${ready.profileCompleteness}% filled in`);
    add('resume', 'Resume ready', !!student.resumeUrl, student.resumeUrl ? 'On your profile' : 'Upload or build one');
    add('skills', 'First verified skill', verified > 0, `${verified} verified`);
    add('aptitude', 'Aptitude cleared', aptitude !== null && aptitude >= 60, aptitude === null ? 'Not taken yet' : `${aptitude}/100`);
    add('apply', 'First application', apps.length > 0, `${apps.length} sent`);
    add('offer', 'First offer', offers.length > 0, offers.length ? `${offers.length} in hand` : 'Still to come');
    headline = offers.length ? 'You already hold an offer' : apps.length ? 'You are in the race' : 'Three steps to your first application';
    line = offers.length
      ? 'Keep the streak going: a second offer is what most students never get.'
      : apps.length ? 'Every drive you enter is practice for the interview you actually want.'
        : 'Finish the profile, take the aptitude test, then apply to one drive this week.';
  } else if (user.role === 'recruiter') {
    const drives = db.drives.filter((d) => d.companyId === user.companyId);
    const driveIds = new Set(drives.map((d) => d.id));
    const apps = db.applications.filter((a) => driveIds.has(a.driveId));
    const hires = apps.filter((a) => a.currentStage === 'offer_accepted');
    const unlocks = db.creditUnlocks.filter((u) => u.companyId === user.companyId);
    add('drive', 'First role posted', drives.length > 0, `${drives.length} posted`);
    add('candidate', 'First candidate', apps.length > 0, `${apps.length} received`);
    add('shortlist', 'First shortlist unlocked', unlocks.length > 0, `${unlocks.length} unlocked`);
    add('volume', 'Ten candidates', apps.length >= 10, `${apps.length} so far`);
    add('hire', 'First hire', hires.length > 0, hires.length ? `${hires.length} hired` : 'Still to come');
    headline = hires.length ? 'You have hired from campus' : apps.length ? 'Your pipeline is filling' : 'Post a role and watch the applications arrive';
    line = hires.length ? 'One more hire this cycle puts you ahead of most teams on this platform.'
      : apps.length ? 'Shortlist early: the best candidates accept the first good offer.'
        : 'A role posted today starts collecting candidates from every partner college.';
  } else if (user.role === 'tpo') {
    const students = db.students.filter((s) => s.tenantId === user.tenantId);
    const drives = db.drives.filter((d) => d.tenantId === user.tenantId);
    const driveIds = new Set(drives.map((d) => d.id));
    const apps = db.applications.filter((a) => driveIds.has(a.driveId));
    const placed = apps.filter((a) => a.currentStage === 'offer_accepted');
    const pendingMarks = students.filter((s) => s.cgpaStatus === 'pending').length;
    const verifiedBadges = db.studentSkills.filter((s) => s.tenantId === user.tenantId && s.badgeStatus === 'verified').length;
    add('placed', 'First student placed', placed.length > 0, `${placed.length} placed`);
    add('ten', 'Ten students placed', placed.length >= 10, `${placed.length} so far`);
    add('drives', 'Five drives open', drives.filter((d) => d.status === 'open').length >= 5, `${drives.filter((d) => d.status === 'open').length} open`);
    add('marks', 'Marksheets reviewed', pendingMarks === 0, pendingMarks === 0 ? 'Queue clear' : `${pendingMarks} waiting`);
    add('badges', '25 verified badges', verifiedBadges >= 25, `${verifiedBadges} verified`);
    headline = placed.length ? `${placed.length} student${placed.length === 1 ? '' : 's'} placed this cycle` : 'Your first placement is close';
    line = placed.length ? 'Each placement is a number the next recruiter reads before choosing your campus.'
      : 'Open a drive and clear the marksheet queue: those two move the first student through.';
  } else if (user.role === 'mentor') {
    const profile = findMentorByUser(user.id);
    if (!profile) return res.status(404).json({ error: 'Mentor profile not found' });
    const bookings = db.bookings.filter((b) => b.mentorId === profile.id);
    const done = bookings.filter((b) => b.status === 'RELEASED');
    add('approved', 'Listed on the platform', profile.status === 'active', profile.status === 'active' ? 'Live' : 'Waiting for approval');
    add('first', 'First session', done.length > 0, `${done.length} completed`);
    add('five', 'Five sessions', done.length >= 5, `${done.length} so far`);
    add('rating', 'Rated 4.5 or better', (profile.rating || 0) >= 4.5, profile.rating ? `${profile.rating}/5` : 'No ratings yet');
    add('ten', 'Ten sessions', done.length >= 10, `${done.length} so far`);
    headline = done.length ? `${done.length} session${done.length === 1 ? '' : 's'} completed` : 'Your first session is waiting';
    line = done.length ? 'Students book the mentor whose last session went well: keep the notes short and useful.'
      : 'Open two slots this week and the first student through the door starts your rating.';
  } else {
    const colleges = db.tenants.length;
    const students = db.students.length;
    const drives = db.drives.length;
    const apps = db.applications.length;
    add('college', 'First college onboarded', colleges >= 1, `${colleges} on the platform`);
    add('students', '100 students enrolled', students >= 100, `${students} enrolled`);
    add('drives', '10 drives posted', drives >= 10, `${drives} posted`);
    add('apps', '100 applications', apps >= 100, `${apps} received`);
    add('five', 'Five colleges live', colleges >= 5, `${colleges} live`);
    headline = `${colleges} colleges, ${students} students, ${apps} applications`;
    line = 'Every number here is a campus that started with one placement officer opening this page.';
  }

  const done = milestones.filter((m) => m.done).length;
  const next = milestones.find((m) => !m.done) || null;
  res.json({
    role: user.role,
    headline,
    line,
    progress: { done, total: milestones.length, pct: milestones.length ? Math.round((done / milestones.length) * 100) : 0 },
    next,
    milestones,
  });
});


// ---------------------------------------------------------------- support and complaint tickets
// One place every role can raise a problem. Where a ticket goes is decided by its
// category, not by the person who raised it: a college request is worked by that
// college's placement cell and the platform together, while a complaint about a
// recruiter or a mentor goes to the platform only - never to the person it is about.
const TICKET_CATEGORIES = [
  { id: 'account', label: 'Account or sign-in problem', audience: 'college', about: 'college' },
  { id: 'roll_number', label: 'Roll number or student record', audience: 'college', about: 'college' },
  { id: 'email', label: 'Email on file', audience: 'college', about: 'college' },
  { id: 'eligibility', label: 'Eligibility or verification', audience: 'college', about: 'college' },
  { id: 'college_data', label: 'College data or a drive', audience: 'college', about: 'college' },
  { id: 'fees', label: 'College fees or plan billing', audience: 'college', about: 'college' },
  { id: 'recruiter_money', label: 'Recruiter asked for money after the offer', audience: 'admin', about: 'recruiter', priority: 'high' },
  { id: 'mentor_reschedule', label: 'Mentor keeps rescheduling sessions', audience: 'admin', about: 'mentor', priority: 'high' },
  { id: 'recruiter_conduct', label: 'Complaint about a recruiter', audience: 'admin', about: 'recruiter' },
  { id: 'mentor_conduct', label: 'Complaint about a mentor', audience: 'admin', about: 'mentor' },
  { id: 'college_conduct', label: 'Complaint about my college', audience: 'admin', about: 'college' },
  { id: 'payment', label: 'Payment or refund', audience: 'admin', about: 'payment' },
  { id: 'technical', label: 'Technical problem', audience: 'admin', about: 'none' },
  { id: 'other', label: 'Something else', audience: 'admin', about: 'none' },
];
// A ticket is never closed by staff alone: closing moves it to awaiting_student and
// the person who raised it says whether it is really fixed. Only their confirmation
// makes it 'resolved'.
const TICKET_STATUSES = ['open', 'in_progress', 'awaiting_student', 'resolved'];
const STATUS_LABELS = { open: 'Open', in_progress: 'In progress', awaiting_student: 'Waiting for student', resolved: 'Resolved' };
const categoryOf = (id) => TICKET_CATEGORIES.find((c) => c.id === id) || null;

function ticketCard(ticket) {
  const tenant = ticket.tenantId ? findTenant(ticket.tenantId) : null;
  return {
    ...ticket,
    tenantName: tenant ? tenant.name : 'Platform',
    categoryLabel: categoryOf(ticket.category)?.label || ticket.category,
    statusLabel: STATUS_LABELS[ticket.status] || ticket.status,
  };
}

// Who may open a ticket. The raiser always can, the platform always can, and a
// college request is also visible to that college's placement cell. A recruiter or
// mentor a complaint is about is none of those, so it never reaches them.
function canSeeTicket(user, ticket) {
  if (!user || !ticket) return false;
  if (user.role === 'super_admin') return true;
  if (ticket.raisedByUserId === user.id) return true;
  if (ticket.audience === 'college' && user.role === 'tpo' && user.tenantId && user.tenantId === ticket.tenantId) return true;
  return false;
}

function ticketWatchers(ticket) {
  const ids = new Set();
  if (ticket.audience === 'college' && ticket.tenantId) {
    for (const u of db.users.filter((x) => x.tenantId === ticket.tenantId && x.role === 'tpo')) ids.add(u.id);
  }
  for (const u of db.users.filter((x) => x.role === 'super_admin')) ids.add(u.id);
  return ids;
}

/**
 * Mails one party about a ticket. Support mail is a college/platform update, so it
 * obeys the "Account and college updates" switch like the rest.
 */
function mailTicket(userId, ticket, subject, body) {
  const user = userId ? findUser(userId) : null;
  if (!user || !user.email) return;
  sendEmail({ to: user.email, subject, text: body, category: 'accountUpdates', tenantId: ticket.tenantId, actorUserId: null, event: 'ticket.update' }).catch(() => {});
}

/** Everyone who works this ticket, minus one person (usually the actor). */
function ticketStaff(ticket, exceptUserId = null) {
  return [...ticketWatchers(ticket)].filter((id) => id !== exceptUserId);
}

const ticketLink = (ticket) => `${appLink()}/support?ticket=${ticket.id}`;

function ticketEvent(ticket, actor, action, note = '') {
  ticket.events.push({
    id: nextId('tev'), at: new Date().toISOString(),
    actorUserId: actor?.id || null, actorName: actor?.name || 'System', actorRole: actor?.role || null,
    action, note,
  });
  ticket.updatedAt = new Date().toISOString();
}

/** Resolves the record a ticket is about, so the ticket carries a readable name. */
function resolveTicketAbout(type, id, user) {
  const out = { aboutType: type || 'none', aboutId: null, aboutLabel: '', targetUserId: null };
  if (!type || type === 'none' || !id) return out;
  if (type === 'college') {
    const tenant = findTenant(id);
    if (!tenant) return out;
    return { aboutType: 'college', aboutId: tenant.id, aboutLabel: tenant.name, targetUserId: null };
  }
  if (type === 'recruiter') {
    const u = findUser(id);
    if (!u || u.role !== 'recruiter') return out;
    const company = u.companyId ? db.companies.find((c) => c.id === u.companyId) : null;
    return { aboutType: 'recruiter', aboutId: u.id, aboutLabel: `${u.name}${company ? ' · ' + company.name : ''}`, targetUserId: u.id };
  }
  if (type === 'mentor') {
    const u = findUser(id);
    if (!u || u.role !== 'mentor') return out;
    return { aboutType: 'mentor', aboutId: u.id, aboutLabel: u.name, targetUserId: u.id };
  }
  if (type === 'job') {
    const drive = findDrive(id);
    if (!drive) return out;
    const company = findCompany(drive.companyId);
    const owner = db.users.find((u) => u.companyId === drive.companyId && u.role === 'recruiter') || null;
    return { aboutType: 'job', aboutId: drive.id, aboutLabel: `${company?.name || 'Company'} · ${drive.role}`, targetUserId: owner ? owner.id : null };
  }
  if (type === 'application') {
    const app = findApplication(id);
    if (!app) return out;
    const drive = findDrive(app.driveId);
    const student = findStudent(app.studentId);
    return {
      aboutType: 'application', aboutId: app.id,
      aboutLabel: `${student?.rollNo || 'Student'} · ${findCompany(drive?.companyId)?.name || 'Drive'}`,
      targetUserId: null,
    };
  }
  if (type === 'payment') {
    const payment = db.payments.find((p) => p.id === id);
    if (!payment) return out;
    return { aboutType: 'payment', aboutId: payment.id, aboutLabel: `${payment.id} · ₹${payment.amount}`, targetUserId: null };
  }
  return out;
}

api.get('/tickets/categories', authenticate, (req, res) => {
  res.json({ categories: TICKET_CATEGORIES, statuses: TICKET_STATUSES });
});

// The records a ticket can point at: what the person already has a relationship with.
api.get('/tickets/lookups', authenticate, (req, res) => {
  const user = req.user;
  const colleges = user.role === 'super_admin' || user.role === 'recruiter' || user.role === 'mentor'
    ? db.tenants.filter((t) => t.status === 'active').map((t) => ({ id: t.id, name: t.name }))
    : db.tenants.filter((t) => t.id === user.tenantId).map((t) => ({ id: t.id, name: t.name }));

  let driveIds = db.drives.filter((d) => d.status !== 'draft').map((d) => d.id);
  if (user.role === 'student') {
    const mine = db.students.find((s) => s.userId === user.id);
    const apps = mine ? db.applications.filter((a) => a.studentId === mine.id) : [];
    driveIds = [...new Set(apps.map((a) => a.driveId))];
  } else if (user.role === 'tpo') {
    driveIds = db.drives.filter((d) => d.tenantId === user.tenantId).map((d) => d.id);
  } else if (user.role === 'recruiter') {
    driveIds = db.drives.filter((d) => d.companyId === user.companyId).map((d) => d.id);
  }
  const jobs = driveIds.map((id) => findDrive(id)).filter(Boolean)
    .map((d) => ({ id: d.id, label: `${findCompany(d.companyId)?.name || 'Company'} · ${d.role}` }));

  const recruiters = db.users.filter((u) => u.role === 'recruiter' && u.status === 'active')
    .map((u) => ({ id: u.id, label: `${u.name} · ${db.companies.find((c) => c.id === u.companyId)?.name || ''}`.trim() }));
  const mentors = db.users.filter((u) => u.role === 'mentor' && u.status === 'active')
    .map((u) => ({ id: u.id, label: u.name }));
  const apps = user.role === 'student'
    ? (() => { const mine = db.students.find((s) => s.userId === user.id); return mine ? db.applications.filter((a) => a.studentId === mine.id) : []; })()
    : [];
  const applications = apps.map((a) => {
    const drive = findDrive(a.driveId);
    return { id: a.id, label: `${findCompany(drive?.companyId)?.name || 'Drive'} · ${drive?.role || ''}` };
  });
  res.json({ colleges, recruiters, mentors, jobs, applications });
});

api.post('/tickets', authenticate, async (req, res) => {
  const user = req.user;
  const body = req.body || {};
  const category = categoryOf(clean(body.category));
  if (!category) return res.status(422).json({ error: 'Pick what the request is about' });
  const subject = clean(body.subject);
  const detail = clean(body.detail);
  if (subject.length < 4) return res.status(422).json({ error: 'Give the request a short subject' });
  if (detail.length < 10) return res.status(422).json({ error: 'Describe the problem in a line or two' });
  if (detail.length > 4000) return res.status(422).json({ error: 'Keep the description under 4000 characters' });

  const about = resolveTicketAbout(clean(body.aboutType) || category.about, clean(body.aboutId), user);
  const now = new Date().toISOString();
  const ticket = {
    id: nextId('tkt'),
    tenantId: user.tenantId || (about.aboutType === 'college' ? about.aboutId : null),
    raisedByUserId: user.id, raisedByName: user.name, raisedByRole: user.role,
    category: category.id, audience: category.audience, priority: category.priority || 'normal',
    subject: subject.slice(0, 140), detail,
    aboutType: about.aboutType, aboutId: about.aboutId, aboutLabel: about.aboutLabel,
    targetUserId: about.targetUserId || null,
    status: 'open',
    messages: [{
      id: nextId('tmsg'), authorUserId: user.id, authorName: user.name, authorRole: user.role,
      body: detail, kind: 'detail', createdAt: now,
    }],
    events: [],
    createdAt: now, updatedAt: now, resolvedAt: null, resolvedBy: null,
    actionTaken: null,
  };
  ticketEvent(ticket, user, 'created', `Raised as "${category.label}"`);
  db.tickets.push(ticket);

  // Everyone who should see it hears about it. The party a complaint is about never does.
  for (const userId of ticketWatchers(ticket)) {
    if (userId === user.id) continue;
    notifyUser(userId, {
      title: `New ${category.audience === 'college' ? 'college' : 'platform'} request: ${ticket.subject}`,
      body: `${user.name} raised "${category.label}".`,
      kind: 'info', link: `/support?ticket=${ticket.id}`, tenantId: ticket.tenantId,
    });
    mailTicket(userId, ticket, `New ${category.audience === 'college' ? 'college' : 'platform'} request: ${ticket.subject}`, [
      `${user.name} (${user.role === 'student' ? 'student' : user.role}) raised a request.`,
      '',
      `Subject: ${ticket.subject}`,
      `About: ${category.label}${ticket.aboutLabel ? ` · ${ticket.aboutLabel}` : ''}`,
      '',
      ticket.detail,
      '',
      `Open the thread and reply: ${ticketLink(ticket)}`,
    ].join('\n'));
  }
  audit({ tenantId: ticket.tenantId, actorUserId: user.id, action: 'ticket.created', entityType: 'ticket', entityId: ticket.id, metadata: { category: ticket.category, audience: ticket.audience, about: ticket.aboutType } });
  res.status(201).json({ ticket: ticketCard(ticket), message: 'Request raised.' });
});

api.get('/tickets', authenticate, (req, res) => {
  const user = req.user;
  let rows = db.tickets.slice();
  if (user.role === 'super_admin') {
    const status = clean(req.query.status);
    const category = clean(req.query.category);
    const tenantId = clean(req.query.tenantId);
    if (status) rows = rows.filter((t) => t.status === status);
    if (category) rows = rows.filter((t) => t.category === category);
    if (tenantId) rows = rows.filter((t) => t.tenantId === tenantId);
  } else if (user.role === 'tpo') {
    rows = rows.filter((t) => t.audience === 'college' && t.tenantId === user.tenantId);
  } else {
    rows = rows.filter((t) => t.raisedByUserId === user.id);
  }
  rows.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const counts = { open: 0, in_progress: 0, resolved: 0 };
  for (const t of rows) counts[t.status] = (counts[t.status] || 0) + 1;
  res.json({
    tickets: rows.map(ticketCard), counts,
    categories: TICKET_CATEGORIES, statuses: TICKET_STATUSES,
    scope: user.role === 'super_admin' ? 'all' : user.role === 'tpo' ? 'college' : 'mine',
  });
});

api.get('/tickets/:id', authenticate, (req, res) => {
  const ticket = db.tickets.find((t) => t.id === req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  // Answer exactly as if it did not exist: the person a complaint is about must not
  // learn that it exists, let alone what it says.
  if (!canSeeTicket(req.user, ticket)) return res.status(404).json({ error: 'Request not found' });
  const staff = req.user.role === 'super_admin' || (req.user.role === 'tpo' && ticket.audience === 'college' && ticket.tenantId === req.user.tenantId);
  res.json({
    ticket: ticketCard(ticket),
    canReply: true,
    canResolve: staff,
    canConfirm: !staff && ticket.raisedByUserId === req.user.id && ticket.status === 'awaiting_student',
    statusLabels: STATUS_LABELS,
  });
});

api.post('/tickets/:id/reply', authenticate, (req, res) => {
  const ticket = db.tickets.find((t) => t.id === req.params.id);
  if (!ticket || !canSeeTicket(req.user, ticket)) return res.status(404).json({ error: 'Request not found' });
  if (ticket.status === 'resolved') return res.status(409).json({ error: 'This request is closed. Raise a new one if it is still a problem.' });
  const body = clean(req.body?.body);
  if (body.length < 2) return res.status(422).json({ error: 'Write a reply first' });
  if (body.length > 4000) return res.status(422).json({ error: 'Keep the reply under 4000 characters' });
  const now = new Date().toISOString();
  // A double submit (or a retried request) must not stack the same reply twice.
  const last = ticket.messages[ticket.messages.length - 1];
  if (last && last.authorUserId === req.user.id && last.body === body && (Date.now() - Date.parse(last.createdAt)) < 5 * 60 * 1000) {
    return res.json({ ticket: ticketCard(ticket), duplicate: true });
  }
  ticket.messages.push({ id: nextId('tmsg'), authorUserId: req.user.id, authorName: req.user.name, authorRole: req.user.role, body, kind: 'reply', createdAt: now });
  const fromRaiser = req.user.id === ticket.raisedByUserId;
  const wasOpen = ticket.status === 'open';
  // Staff answering moves it to in progress. The raiser writing while a close is
  // waiting for their confirmation means it is not fixed: back to the staff.
  if (wasOpen && !fromRaiser) ticket.status = 'in_progress';
  if (fromRaiser && ticket.status === 'awaiting_student') {
    ticket.status = 'open';
    ticket.resolvedAt = null;
    ticket.resolvedBy = null;
  }
  ticketEvent(ticket, req.user, 'replied', '');
  const heard = new Set();
  if (!fromRaiser) heard.add(ticket.raisedByUserId);
  for (const userId of ticketStaff(ticket, req.user.id)) heard.add(userId);
  heard.delete(null);
  for (const userId of heard) {
    if (userId === req.user.id) continue;
    notifyUser(userId, {
      title: `Reply on "${ticket.subject}"`,
      body: `${req.user.name}: ${body.slice(0, 120)}`,
      kind: 'info', link: `/support?ticket=${ticket.id}`, tenantId: ticket.tenantId,
    });
    mailTicket(userId, ticket, `Reply on "${ticket.subject}"`, [
      `${req.user.name} replied on the request "${ticket.subject}".`,
      '',
      body,
      '',
      `Read the thread and answer: ${ticketLink(ticket)}`,
    ].join('\n'));
  }
  audit({ tenantId: ticket.tenantId, actorUserId: req.user.id, action: 'ticket.replied', entityType: 'ticket', entityId: ticket.id, metadata: {} });
  res.json({ ticket: ticketCard(ticket) });
});

api.patch('/tickets/:id/status', authenticate, (req, res) => {
  const ticket = db.tickets.find((t) => t.id === req.params.id);
  if (!ticket || !canSeeTicket(req.user, ticket)) return res.status(404).json({ error: 'Request not found' });
  const status = clean(req.body?.status);
  if (!TICKET_STATUSES.includes(status)) return res.status(422).json({ error: 'Unknown status' });
  const allowed = req.user.role === 'super_admin'
    || (req.user.role === 'tpo' && ticket.audience === 'college' && ticket.tenantId === req.user.tenantId);
  if (!allowed) return res.status(403).json({ error: 'Only the placement cell or the platform can change this status' });
  // Staff cannot close a ticket on their own word: their close is a question to the
  // person who raised it, and only that person's confirmation makes it resolved.
  const asked = status === 'resolved' ? 'awaiting_student' : status;
  ticket.status = asked;
  ticket.resolvedAt = null;
  ticket.resolvedBy = null;
  ticket.closedByName = asked === 'awaiting_student' ? req.user.name : null;
  ticket.closedAt = asked === 'awaiting_student' ? new Date().toISOString() : null;
  ticketEvent(ticket, req.user, 'status', asked === 'awaiting_student' ? 'Closed, waiting for the student to confirm' : asked === 'in_progress' ? 'Moved to in progress' : 'Reopened');
  if (asked === 'awaiting_student') {
    const raiser = findUser(ticket.raisedByUserId);
    notifyUser(ticket.raisedByUserId, {
      title: `"${ticket.subject}" is marked solved - is it?`,
      body: `${req.user.name} closed this request. Confirm it is solved, or send it back if it is not.`,
      kind: 'info', link: `/support?ticket=${ticket.id}`, tenantId: ticket.tenantId,
    });
    mailTicket(ticket.raisedByUserId, ticket, `Is this solved? "${ticket.subject}"`, [
      `${req.user.name} marked your request as solved.`,
      '',
      `Subject: ${ticket.subject}`,
      '',
      'If it is solved, confirm it and the request closes for good. If it is not, send it back and the thread opens again.',
      '',
      `Confirm or send it back: ${ticketLink(ticket)}`,
    ].join('\n'));
    if (!raiser) { /* the account is gone; the platform still sees the ticket */ }
  } else {
    for (const userId of ticketWatchers(ticket)) {
      if (userId === req.user.id) continue;
      notifyUser(userId, { title: `"${ticket.subject}" is ${asked === 'in_progress' ? 'in progress' : 'open again'}`, body: `Updated by ${req.user.name}.`, kind: 'info', link: `/support?ticket=${ticket.id}`, tenantId: ticket.tenantId });
    }
  }
  audit({ tenantId: ticket.tenantId, actorUserId: req.user.id, action: 'ticket.status', entityType: 'ticket', entityId: ticket.id, metadata: { status: asked } });
  res.json({ ticket: ticketCard(ticket) });
});

// The person who raised it has the last word. Confirming closes it for good; sending
// it back puts it in front of the placement cell or the platform again.
api.post('/tickets/:id/confirm', authenticate, (req, res) => {
  const ticket = db.tickets.find((t) => t.id === req.params.id);
  if (!ticket || !canSeeTicket(req.user, ticket)) return res.status(404).json({ error: 'Request not found' });
  if (ticket.raisedByUserId !== req.user.id) return res.status(403).json({ error: 'Only the person who raised this request can confirm it' });
  if (ticket.status === 'resolved') return res.json({ ticket: ticketCard(ticket), alreadyResolved: true });
  if (ticket.status !== 'awaiting_student') return res.status(409).json({ error: 'This request is not waiting for your confirmation.' });
  ticket.status = 'resolved';
  ticket.resolvedAt = new Date().toISOString();
  ticket.resolvedBy = req.user.name;
  ticketEvent(ticket, req.user, 'confirmed', 'Confirmed solved');
  for (const userId of ticketStaff(ticket)) {
    notifyUser(userId, { title: `"${ticket.subject}" is confirmed solved`, body: `${req.user.name} confirmed the fix.`, kind: 'info', link: `/support?ticket=${ticket.id}`, tenantId: ticket.tenantId });
    mailTicket(userId, ticket, `Confirmed solved: "${ticket.subject}"`, [
      `${req.user.name} confirmed that "${ticket.subject}" is solved.`,
      '',
      `The thread is closed: ${ticketLink(ticket)}`,
    ].join('\n'));
  }
  audit({ tenantId: ticket.tenantId, actorUserId: req.user.id, action: 'ticket.confirmed', entityType: 'ticket', entityId: ticket.id, metadata: {} });
  res.json({ ticket: ticketCard(ticket) });
});

api.post('/tickets/:id/reopen', authenticate, (req, res) => {
  const ticket = db.tickets.find((t) => t.id === req.params.id);
  if (!ticket || !canSeeTicket(req.user, ticket)) return res.status(404).json({ error: 'Request not found' });
  if (ticket.raisedByUserId !== req.user.id) return res.status(403).json({ error: 'Only the person who raised this request can send it back' });
  if (ticket.status === 'open') return res.json({ ticket: ticketCard(ticket), alreadyOpen: true });
  const note = clean(req.body?.reason);
  ticket.status = 'open';
  ticket.resolvedAt = null;
  ticket.resolvedBy = null;
  // What they typed is part of the conversation, not a hidden reason field.
  if (note.length >= 2) {
    ticket.messages.push({ id: nextId('tmsg'), authorUserId: req.user.id, authorName: req.user.name, authorRole: req.user.role, body: note, kind: 'reply', createdAt: new Date().toISOString() });
  }
  ticketEvent(ticket, req.user, 'reopened', 'Sent back, not solved');
  for (const userId of ticketStaff(ticket)) {
    notifyUser(userId, { title: `"${ticket.subject}" is not solved`, body: `${req.user.name} sent it back${note ? `: ${note.slice(0, 120)}` : '.'}`, kind: 'info', link: `/support?ticket=${ticket.id}`, tenantId: ticket.tenantId });
    mailTicket(userId, ticket, `Still not solved: "${ticket.subject}"`, [
      `${req.user.name} says the request is not solved.`,
      '',
      `Subject: ${ticket.subject}`,
      note ? `They wrote: ${note}` : '',
      '',
      `Pick it up again: ${ticketLink(ticket)}`,
    ].filter(Boolean).join('\n'));
  }
  audit({ tenantId: ticket.tenantId, actorUserId: req.user.id, action: 'ticket.reopened', entityType: 'ticket', entityId: ticket.id, metadata: {} });
  res.json({ ticket: ticketCard(ticket) });
});

// ---------------------------------------------------------------- reset
api.post('/admin/reset', authenticate, requireRole('super_admin'), async (req, res) => {
  if (!persistence) return res.status(503).json({ error: 'Database is not ready yet' });
  const counts = await persistence.resetToSeed();
  audit({ tenantId: null, actorUserId: req.user.id, action: 'database.reset', entityType: 'database', entityId: 'campus_placement', metadata: counts });
  res.json({ ok: true, counts });
});

// ---------------------------------------------------------------- files
api.get('/files/*', authenticate, (req, res) => {
  const key = '/' + (req.params[0] || '');
  const prefix = req.tenantId ? `/${req.tenantId}/` : null;
  if (!prefix || !key.startsWith(prefix)) return res.status(403).json({ error: 'That file belongs to another college' });
  res.json({ key, served: true, note: 'Signed URLs would be issued here in production.' });
});
