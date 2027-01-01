// One-time codes sent by email: verifying a college's contact address at
// registration, resetting a password, and an optional sign-in code for a college
// or recruiter account. The four demo logins never ask for one.
//
// With SMTP configured the code goes out by mail. With nothing configured the code
// is printed to the server console and returned to the caller as `devCode`, flagged
// so the page can say plainly that it is a development code and no mail was sent.
import { randomInt } from 'node:crypto';
import { db, audit } from './store.js';
import { sendEmail, smtpConfigured, appUrl } from './notify.js';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_PURPOSES = ['register', 'reset', 'login'];

const slot = (purpose, email) => `${purpose}:${String(email || '').trim().toLowerCase()}`;

export function issueOtp(purpose, email) {
    const code = String(randomInt(100000, 1000000));
    db.otps.set(slot(purpose, email), { code, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0, usedAt: null, purpose });
    return code;
}

export function clearOtp(purpose, email) {
    db.otps.delete(slot(purpose, email));
}

/** True when the code matched; the record is burned on success. */
export function consumeOtp(purpose, email, code) {
    const key = slot(purpose, email);
    const row = db.otps.get(key);
    if (!row || row.usedAt || row.expiresAt <= Date.now()) return false;
    row.attempts += 1;
    if (row.attempts > OTP_MAX_ATTEMPTS) { db.otps.delete(key); return false; }
    if (String(code || '').trim() !== row.code) return false;
    row.usedAt = Date.now();
    return true;
}

export function clearOtpsFor(email) {
    for (const [key, row] of db.otps) if (key.endsWith(`:${String(email || '').trim().toLowerCase()}`)) db.otps.delete(key);
}

const SUBJECTS = {
    register: 'Your Campus Placement verification code',
    reset: 'Your Campus Placement password reset code',
    login: 'Your Campus Placement sign-in code',
};

const testHookEnabled = () =>
    ['development', 'test'].includes(String(process.env.NODE_ENV || '').trim().toLowerCase())
    && String(process.env.OTP_TEST_HOOK || '').trim() === '1';

const LINES = {
    register: 'Use this code to verify the contact address on your college account.',
    reset: 'Use this code to set a new password.',
    login: 'Use this code to finish signing in.',
};

export function otpBody({ purpose, code, minutes = 10 }) {
    return [
        LINES[purpose] || 'Use this code to continue.',
        '',
        `    ${code}`,
        '',
        `The code works once and expires in ${minutes} minutes.`,
        `If you did not ask for it, ignore this message and your account stays as it is.`,
        '',
        `Campus Placement Platform - ${appUrl()}`,
    ].join('\n');
}

/**
 * Sends the code. Real SMTP is the only delivery path for people: with nothing
 * configured the caller is told delivery is unavailable rather than shown a fake
 * code. `OTP_TEST_HOOK=1` is a test-only switch that prints the code and returns
 * it, so automated checks can finish a flow without a mailbox. It is off by
 * default and is never a user-facing feature.
 */
export async function deliverOtp({ purpose, email, code, tenantId = null }) {
    const body = otpBody({ purpose, code });
    if (smtpConfigured()) {
        const sent = await sendEmail({ to: email, subject: SUBJECTS[purpose] || 'Your code', text: body, tenantId, actorUserId: null, event: `otp.${purpose}` }).catch((err) => {
            console.error(`[otp] ${purpose} mail to ${email} failed: ${err?.message || err}`);
            return null;
        });
        if (sent?.ok && sent.mode === 'smtp') {
            return { delivery: 'email', devCode: null, expiresInMinutes: Math.round(OTP_TTL_MS / 60000) };
        }
        clearOtp(purpose, email);
        return { delivery: 'failed', devCode: null, expiresInMinutes: Math.round(OTP_TTL_MS / 60000) };
    }
    if (testHookEnabled()) {
        console.log(`\n[otp][test hook] ${purpose} code for ${email}: ${code}\n`);
        return { delivery: 'test-hook', devCode: code, expiresInMinutes: Math.round(OTP_TTL_MS / 60000) };
    }
    clearOtp(purpose, email);
    return { delivery: 'unconfigured', devCode: null, expiresInMinutes: Math.round(OTP_TTL_MS / 60000) };
}

export function auditOtp(purpose, email, outcome, tenantId = null) {
    audit({ tenantId, actorUserId: null, action: `auth.otp_${outcome}`, entityType: 'email', entityId: String(email || '').toLowerCase(), metadata: { purpose } });
}
