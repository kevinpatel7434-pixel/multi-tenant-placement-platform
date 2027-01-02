// Notifications: email through Nodemailer when SMTP is configured in server/.env,
// and the console when it is not. SMS sits behind the same shape and stays
// disabled until a provider account is filled in.
//
// Nothing here may break the action that triggered it. Every send is caught,
// logged, and written to the audit log; the caller fires and forgets.
import { audit } from './store.js';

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
                : 'SMTP is not configured: messages are written to the server console instead.',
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

let transport = null;
let transportChecked = false;

async function mailer() {
    if (transportChecked) return transport;
    transportChecked = true;
    if (!smtpConfigured()) return null;
    try {
        const nodemailer = (await import('nodemailer')).default;
        transport = nodemailer.createTransport({
            host: env('SMTP_HOST'),
            port: Number(env('SMTP_PORT')),
            secure: Number(env('SMTP_PORT')) === 465,
            auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
        });
    } catch (err) {
        console.warn(`[notify] nodemailer is not installed (${err.message}); email falls back to the console.`);
        transport = null;
    }
    return transport;
}

const consoleLine = (channel, to, subject, text) => {
    console.log(`[notify] ${channel} -> ${to}\n  subject: ${subject}\n  ${text.replace(/\n/g, '\n  ')}`);
};

/**
 * Sends one plain-text email. Returns { ok, mode, error? } and never throws.
 * mode 'console' means nothing left the machine: SMTP is not configured, or
 * nodemailer is not installed.
 */
export async function sendEmail({ to, subject, text, tenantId = null, actorUserId = null, event = 'email' }) {
    if (!to) return { ok: false, mode: 'console', error: 'no recipient' };
    if (!smtpConfigured()) {
        consoleLine('email (SMTP not configured)', to, subject, text);
        return { ok: true, mode: 'console' };
    }
    const sender = await mailer();
    if (!sender) {
        consoleLine('email (nodemailer missing)', to, subject, text);
        return { ok: true, mode: 'console' };
    }
    try {
        await sender.sendMail({ from: env('MAIL_FROM'), to, subject, text });
        return { ok: true, mode: 'smtp' };
    } catch (err) {
        const message = err?.message || String(err);
        console.error(`[notify] email to ${to} failed: ${message}`);
        audit({
            tenantId, actorUserId, action: 'notification.email_failed',
            entityType: 'notification', entityId: to, metadata: { event, error: message },
        });
        return { ok: false, mode: 'smtp', error: message };
    }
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
