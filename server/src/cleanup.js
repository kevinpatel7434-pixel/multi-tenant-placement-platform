// Upload cleanup: nothing a person uploads stays on this machine forever.
//
// Every stored asset is deleted once it is older than UPLOAD_TTL_HOURS (24 by
// default) and the record that points at it is cleared in the same sweep, so the
// app never offers a download for a file that is gone. Seeded demo assets are
// exempt: they ship with the demo data and the recruiter resume bundle needs them.
// UPLOAD_CLEANUP=on turns it on; by default nothing is deleted.
import fs from 'node:fs';
import path from 'node:path';
import { db } from './store.js';
import { UPLOAD_ROOT, assetFilePath } from './storage.js';
import { persistAll } from './repo.js';

const DEFAULT_TTL_HOURS = 24;
const DEFAULT_INTERVAL_MINUTES = 60;

export function uploadTtlHours() {
    const value = Number(process.env.UPLOAD_TTL_HOURS);
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_TTL_HOURS;
}

export function uploadCleanupEnabled() {
    // Off by default: a placement platform keeps a student's resume until they
    // replace or delete it. Set UPLOAD_CLEANUP=on to turn the sweep on.
    return String(process.env.UPLOAD_CLEANUP || '').trim().toLowerCase() === 'on';
}

export function uploadInfo() {
    return {
        ttlHours: uploadTtlHours(),
        cleanup: uploadCleanupEnabled() ? 'on' : 'off',
        seededExempt: true,
    };
}

/** Every file inside UPLOAD_ROOT, relative path -> absolute path. */
function walkUploads() {
    const files = new Map();
    const walk = (dir) => {
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) { walk(full); continue; }
            files.set(full, full);
        }
    };
    walk(UPLOAD_ROOT);
    return files;
}

/**
 * One pass. Deletes assets past the TTL that no seeded record owns, clears the
 * records that pointed at them, and removes files that no record references at
 * all once they are older than the TTL.
 */
export function sweepUploads({ ttlHours = uploadTtlHours(), now = Date.now(), log = console.log } = {}) {
    const cutoff = now - ttlHours * 3600 * 1000;
    const keep = new Set();
    const expired = [];
    const referenced = new Set();
    const summary = { deleted: 0, cleared: 0, kept: 0, orphans: 0, ttlHours };

    const consider = (asset, kind, clear) => {
        if (!asset || !asset.publicId) return;
        const file = assetFilePath(kind, asset);
        if (!file) return;
        referenced.add(file);
        if (asset.seeded) { keep.add(file); summary.kept += 1; return; }
        const at = Date.parse(asset.uploadedAt || asset.createdAt || '');
        if (!Number.isFinite(at) || at > cutoff) { keep.add(file); summary.kept += 1; return; }
        expired.push({ file, kind, clear });
    };

    for (const student of db.students) {
        consider(student.resume, 'resume', () => { student.resume = null; student.resumeUrl = ''; });
        consider(student.marksheet, 'marksheet', () => {
            student.marksheet = null;
            if (student.cgpaStatus === 'pending') student.cgpaStatus = 'not_submitted';
        });
    }
    // A profile photo is an upload like any other: past the TTL it goes, and the
    // record that pointed at it goes with it so nobody draws a missing file.
    for (const user of db.users) {
        consider(user.photo, 'photo', () => { delete user.photo; });
    }
    for (const tenant of db.tenants) {
        const logo = tenant.settings?.branding?.logo;
        consider(logo, 'logo', () => { tenant.settings.branding.logo = null; });
    }

    for (const row of expired) {
        try { fs.rmSync(row.file, { force: true }); summary.deleted += 1; } catch { /* already gone */ }
        row.clear();
        summary.cleared += 1;
    }

    // Anything on disk that no record points at, older than the TTL, is a leftover
    // from a replaced upload or a crashed request.
    for (const file of walkUploads().keys()) {
        if (keep.has(file) || referenced.has(file)) continue;
        let stat = null;
        try { stat = fs.statSync(file); } catch { continue; }
        if (stat.mtimeMs > cutoff) { summary.kept += 1; continue; }
        try { fs.rmSync(file, { force: true }); summary.deleted += 1; summary.orphans += 1; } catch { /* ignore */ }
    }

    if (summary.cleared) log(`[uploads] ${summary.cleared} expired upload(s) deleted (${ttlHours}h TTL)`);
    return summary;
}

/** Runs the sweep now and then on an interval; returns a function that stops it. */
export function startUploadCleanup(mongoDb, log = console.log) {
    if (!uploadCleanupEnabled()) { log('[uploads] cleanup is off (set UPLOAD_CLEANUP=on to enable)'); return () => {}; }
    const minutes = Number(process.env.UPLOAD_CLEANUP_INTERVAL_MINUTES);
    const everyMs = (Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_INTERVAL_MINUTES) * 60 * 1000;
    const run = () => {
        let summary = null;
        try { summary = sweepUploads({ log }); } catch (err) { console.error('[uploads] sweep failed:', err.message); return; }
        if (summary.cleared) persistAll(mongoDb).catch((err) => console.error('[db] write failed:', err.message));
    };
    const timer = setInterval(run, everyMs);
    if (timer.unref) timer.unref();
    setTimeout(run, 5000).unref?.();
    return () => clearInterval(timer);
}
