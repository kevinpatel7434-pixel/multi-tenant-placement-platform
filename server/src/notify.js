// Notifications: email through Nodemailer when SMTP is configured in server/.env,
// and the console when it is not. SMS sits behind the same shape and stays
// disabled until a provider account is filled in.
//
// Nothing here may break the action that triggered it. Every send is caught,
// logged, and written to the audit log; the caller fires and forgets.
import { audit, db } from './store.js';

const env = (key) => String(process.env[key] || '').trim();

export const smtpConfigured = () => Boolean(
    env('SMTP_HOST') && env('SMTP_PORT') && env('SMTP_USER') && env('SMTP_PASS') && env('MAIL_FROM'),
);

export const smsConfigured = () => Boolean(
    env('SMS_PROVIDER') === 'twilio' && env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && env('TWILIO_FROM'),
);

export const whatsappConfigured = () => Boolean(env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_ID'));

export const appUrl = () => env('APP_URL') || 'http://localhost:3000';

/** What the health endpoint reports, so nobody has to guess whether mail is live. */
export function notificationInfo() {
    return {
        email: {
            // Mode only. The endpoint that reports this is public, so the sending
            // address and the SMTP host stay on the server.
            mode: smtpConfigured() ? 'smtp' : 'console',
            note: smtpConfigured()
                ? 'Mail is sent through SMTP.'
                : 'SMTP is not configured: no email is delivered. Messages are only written to the server console.',
        },
        whatsapp: {
            mode: whatsappConfigured() ? 'meta-cloud' : 'console',
            note: whatsappConfigured()
                ? 'WhatsApp reminders are sent through the Meta Cloud API.'
                : 'WhatsApp reminders need a Meta Cloud API account (WHATSAPP_TOKEN, WHATSAPP_PHONE_ID). Messages are written to the server console instead.',
        },
        sms: {
            mode: smsConfigured() ? 'twilio' : 'console',
            note: smsConfigured()
                ? 'SMS is sent through Twilio.'
                : 'SMS needs a provider account (Twilio env vars). Messages are written to the server console instead.',
        },
    };
}

// ------------------------------------------------------- email preferences
// Which notifications a person wants to receive by mail. The bell inside the app
// keeps every notification whatever these say; the switches only decide whether a
// copy is also emailed. One-time codes and password reset links are not
// notifications - they are how someone gets back into their account - so they
// always go and never consult these switches.
export const EMAIL_PREF_KEYS = ['master', 'applicationUpdates', 'interview', 'offer', 'securityAlerts', 'accountUpdates'];

export const EMAIL_PREF_LABELS = {
    master: 'Email notifications',
    applicationUpdates: 'Application updates',
    interview: 'Interview invitations and changes',
    offer: 'Offers',
    securityAlerts: 'Security alerts',
    accountUpdates: 'Account and college updates (approvals, new drives, badges, mentor sessions)',
};

/** The four switches a person can see, and what each one covers. */
export const EMAIL_PREF_GROUPS = ['applicationUpdates', 'interview', 'offer', 'securityAlerts', 'accountUpdates'];

export const DEFAULT_EMAIL_PREFS = Object.freeze({
    master: true,
    applicationUpdates: true,
    interview: true,
    offer: true,
    securityAlerts: true,
    // Account approvals and declines, a new drive posted, badge decisions,
    // mentor sessions, and the college's own announcements.
    accountUpdates: true,
});

/** Every account has a full set of switches, whatever is stored on the row. */
export function normalizeEmailPrefs(raw) {
    const out = { ...DEFAULT_EMAIL_PREFS };
    if (raw && typeof raw === 'object') {
        for (const key of EMAIL_PREF_KEYS) if (typeof raw[key] === 'boolean') out[key] = raw[key];
    }
    return out;
}

// Set by app.js so a decision written by one instance is read by every other one.
let prefReader = null;
export function attachPrefReader(fn) { prefReader = fn; }

async function prefsFor({ to, tenantId }) {
    const email = String(to || '').trim().toLowerCase();
    if (!email) return DEFAULT_EMAIL_PREFS;
    if (prefReader) {
        try {
            const row = await prefReader(email, tenantId);
            if (row) return normalizeEmailPrefs(row.emailPrefs);
        } catch { /* fall back to the working copy below */ }
        // A recruiter or a mentor has no college of their own, and a notification
        // about a college names that college - so the first lookup can miss. The
        // account is the person, not the tenant: ask again without it.
        if (tenantId) {
            try {
                const row = await prefReader(email, null);
                if (row) return normalizeEmailPrefs(row.emailPrefs);
            } catch { /* fall back to the working copy below */ }
        }
    }
    const matches = (u) => String(u.email || '').toLowerCase() === email;
    const local = db.users.find((u) => matches(u) && (!tenantId || u.tenantId === tenantId))
        || db.users.find(matches);
    return normalizeEmailPrefs(local?.emailPrefs);
}

let transport = null;
let transportError = null;
let transportChecked = false;

const smtpPort = () => Number(env('SMTP_PORT') || 587);
const smtpSecure = () => env('SMTP_SECURE').toLowerCase() === 'true' || smtpPort() === 465;
// Port 587 is submission-with-STARTTLS: the connection starts in the clear and must
// be upgraded before the password goes over it.
const smtpRequireTls = () => (env('SMTP_REQUIRE_TLS') ? env('SMTP_REQUIRE_TLS').toLowerCase() === 'true' : smtpPort() === 587);
const smtpTimeout = () => Number(env('SMTP_TIMEOUT_MS') || 15000);
const isIpAddress = (host) => /^[0-9.]+$/.test(host) || host.includes(':');

const maskUser = (value) => {
    if (!value) return null;
    const at = value.indexOf('@');
    if (at < 0) return `${value.slice(0, 2)}***`;
    return `${value.slice(0, 2)}***${value.slice(at)}`;
};

/** The names of the env vars that are still empty, so a failure says what to set. */
export const missingSmtpVars = () =>
    ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'].filter((key) => !env(key));

/** What is set, without the password. Safe to return from an authenticated route. */
export function mailConfig() {
    return {
        configured: smtpConfigured(),
        missing: missingSmtpVars(),
        host: env('SMTP_HOST') || null,
        port: smtpPort(),
        secure: smtpSecure(),
        requireTls: smtpRequireTls() && !smtpSecure(),
        user: maskUser(env('SMTP_USER')),
        from: env('MAIL_FROM') || null,
        appUrl: appUrl(),
    };
}

/**
 * One transport for the whole process, built on first use. Nothing here throws on
 * a missing or wrong setting: a bad SMTP setup must never take the app down, it
 * only makes mail fail with a readable reason.
 */
export async function mailer() {
    if (transportChecked) return transport;
    transportChecked = true;
    if (!smtpConfigured()) {
        transportError = `SMTP is not configured (missing ${missingSmtpVars().join(', ')})`;
        return null;
    }
    try {
        const nodemailer = (await import('nodemailer')).default;
        transport = nodemailer.createTransport({
            host: env('SMTP_HOST'),
            port: smtpPort(),
            secure: smtpSecure(),
            requireTLS: smtpRequireTls() && !smtpSecure(),
            auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
            tls: {
                // Only a test catcher with a self-signed certificate needs this off.
                rejectUnauthorized: env('SMTP_TLS_REJECT_UNAUTHORIZED').toLowerCase() !== 'false',
                // An IP address is not a valid TLS name (RFC 6066); only pass a hostname.
                ...(isIpAddress(env('SMTP_HOST')) ? {} : { servername: env('SMTP_HOST') }),
            },
            connectionTimeout: smtpTimeout(),
            greetingTimeout: smtpTimeout(),
            socketTimeout: smtpTimeout(),
        });
        transportError = null;
    } catch (err) {
        transportError = `nodemailer is not available: ${err?.message || err}`;
        transport = null;
        console.error(`[notify] ${transportError}`);
    }
    return transport;
}

/** Opens a real connection and authenticates, without sending anything. */
export async function verifyMailer() {
    const config = mailConfig();
    if (!config.configured) {
        return { ok: false, configured: false, config, error: transportError || `SMTP is not configured (missing ${config.missing.join(', ')})` };
    }
    const sender = await mailer();
    if (!sender) return { ok: false, configured: true, config, error: transportError || 'mail transport could not be built' };
    try {
        await sender.verify();
        return { ok: true, configured: true, config, error: null };
    } catch (err) {
        return { ok: false, configured: true, config, error: err?.message || String(err) };
    }
}

const consoleLine = (channel, to, subject, text) => {
    console.log(`[notify] ${channel} -> ${to}\n  subject: ${subject}\n  ${text.replace(/\n/g, '\n  ')}`);
};

/**
 * Sends one plain-text email. This is the only way mail leaves the server: OTP
 * codes, password resets and every notification go through it.
 *
 * Returns { ok, sent, mode, messageId?, error? } and never throws.
 * `sent: false` with mode 'console' means SMTP is not configured and the message
 * stayed on this machine - it is reported as a failure, never as a success.
 */
export async function sendEmail({ to, subject, text, category = null, tenantId = null, actorUserId = null, event = 'email' }) {
    if (!to) return { ok: false, sent: false, mode: 'console', error: 'no recipient' };
    // A notification obeys the person's switches; a transactional mail (a code, a
    // reset link) has no category and always goes.
    if (category) {
        const prefs = await prefsFor({ to, tenantId });
        if (!prefs.master) {
            console.log(`[notify] mail to ${to} ("${subject}") not sent: email notifications are off for this account.`);
            return { ok: true, sent: false, mode: 'preference', skipped: 'master', category };
        }
        if (!prefs[category]) {
            console.log(`[notify] mail to ${to} ("${subject}") not sent: "${category}" is off for this account.`);
            return { ok: true, sent: false, mode: 'preference', skipped: category, category };
        }
    }
    if (!smtpConfigured()) {
        const why = `SMTP is not configured (missing ${missingSmtpVars().join(', ')})`;
        console.warn(`[notify] NOT SENT: ${why}. The email to ${to} ("${subject}") stayed on this machine.`);
        consoleLine('console preview, not delivered', to, subject, text);
        return { ok: false, sent: false, mode: 'console', error: `${why} - no mail was sent` };
    }
    const sender = await mailer();
    if (!sender) {
        console.error(`[notify] NOT SENT: ${transportError}. The email to ${to} ("${subject}") stayed on this machine.`);
        consoleLine('console preview, not delivered', to, subject, text);
        return { ok: false, sent: false, mode: 'console', error: `${transportError} - no mail was sent` };
    }
    try {
        const info = await sender.sendMail({ from: env('MAIL_FROM'), to, subject, text });
        console.log(`[notify] email sent to ${to} ("${subject}") id=${info.messageId} ${info.response || ''}`.trim());
        return { ok: true, sent: true, mode: 'smtp', messageId: info.messageId, response: info.response || null, accepted: info.accepted || [] };
    } catch (err) {
        const message = err?.message || String(err);
        console.error(`[notify] email to ${to} failed: ${message}`);
        audit({
            tenantId, actorUserId, action: 'notification.email_failed',
            entityType: 'notification', entityId: to, metadata: { event, error: message },
        });
        return { ok: false, sent: false, mode: 'smtp', error: message };
    }
}

/** Sends a real test message through the same helper the app uses, and reports what happened. */
export async function sendTestMail({ to, requestedBy = null }) {
    const config = mailConfig();
    const subject = 'Campus Placement mail test';
    const body = [
        'This is a test message from the Campus Placement Platform.',
        '',
        `Sent: ${new Date().toISOString()}`,
        `Requested by: ${requestedBy || 'a placement cell admin'}`,
        `SMTP host: ${config.host || '(not set)'}:${config.port}`,
        `Encryption: ${config.secure ? 'implicit TLS' : config.requireTls ? 'STARTTLS' : 'none'}`,
        `From: ${config.from || '(not set)'}`,
        '',
        'If you can read this in your inbox, mail delivery is working.',
        `Campus Placement Platform - ${appUrl()}`,
    ].join('\n');
    const result = await sendEmail({ to, subject, text: body, event: 'mail.test' });
    return { ...result, config, to, subject };
}

/** Sends one SMS through Twilio when configured, the console otherwise. */
export async function sendSms({ to, text, tenantId = null, actorUserId = null, event = 'sms' }) {
    if (!to) return { ok: false, mode: 'console', error: 'no recipient' };
    if (!smsConfigured()) {
        consoleLine('sms (no provider account configured)', to, event, text);
        return { ok: true, mode: 'console' };
    }
    try {
        const sid = env('TWILIO_ACCOUNT_SID');
        const body = new URLSearchParams({ To: to, From: env('TWILIO_FROM'), Body: text });
        const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${Buffer.from(`${sid}:${env('TWILIO_AUTH_TOKEN')}`).toString('base64')}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
        });
        if (!response.ok) throw new Error(`Twilio returned ${response.status}`);
        return { ok: true, mode: 'twilio' };
    } catch (err) {
        const message = err?.message || String(err);
        console.error(`[notify] sms to ${to} failed: ${message}`);
        audit({
            tenantId, actorUserId, action: 'notification.sms_failed',
            entityType: 'notification', entityId: to, metadata: { event, error: message },
        });
        return { ok: false, mode: 'twilio', error: message };
    }
}

/**
 * WhatsApp reminder hook. Same shape as the other channels: a console line when
 * no Meta Cloud API credentials are set, a real send when they are. Meta charges
 * per conversation, so this stays off until an account exists.
 */
export async function sendWhatsApp({ to, text, tenantId = null, actorUserId = null, event = 'whatsapp' }) {
    if (!to) return { ok: false, mode: 'console', error: 'no recipient' };
    if (!whatsappConfigured()) {
        consoleLine('whatsapp (no Meta Cloud API account)', to, event, text);
        return { ok: true, mode: 'console' };
    }
    try {
        const response = await fetch(`https://graph.facebook.com/v20.0/${env('WHATSAPP_PHONE_ID')}/messages`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
        });
        if (!response.ok) throw new Error(`Meta returned ${response.status}`);
        return { ok: true, mode: 'meta-cloud' };
    } catch (err) {
        const message = err?.message || String(err);
        console.error(`[notify] whatsapp to ${to} failed: ${message}`);
        audit({ tenantId, actorUserId, action: 'notification.whatsapp_failed', entityType: 'notification', entityId: to, metadata: { event, error: message } });
        return { ok: false, mode: 'meta-cloud', error: message };
    }
}

/** Sends the same message on both channels, ignoring every failure. */
export function notifyBoth({ email, phone, subject, text, tenantId, actorUserId, event }) {
    if (email) sendEmail({ to: email, subject, text, tenantId, actorUserId, event }).catch(() => {});
    if (phone) sendSms({ to: phone, text: `${subject}\n${text}`, tenantId, actorUserId, event }).catch(() => {});
}
