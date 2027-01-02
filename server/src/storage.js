// Resume storage: Cloudinary when its credentials are in server/.env, local disk otherwise.
// Nothing here reads a key from anywhere but the environment.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Uploads live in `server/.uploads`, which .gitignore covers, so a resume or a
// marksheet can never be committed to the repository. UPLOAD_DIR overrides the
// location for a deployment that keeps its files somewhere else.
const DEFAULT_UPLOAD_ROOT = path.resolve(__dirname, '../.uploads');
const LEGACY_UPLOAD_ROOT = path.resolve(__dirname, '../uploads');
export const UPLOAD_ROOT = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : DEFAULT_UPLOAD_ROOT;

/** The folder older builds wrote to; migrated into UPLOAD_ROOT on boot. */
export const legacyUploadRoot = () => (UPLOAD_ROOT === LEGACY_UPLOAD_ROOT ? null : LEGACY_UPLOAD_ROOT);

/**
 * Moves anything left in the old `server/uploads` folder into UPLOAD_ROOT, keeping
 * the same relative paths, so a demo resume uploaded before this change still opens.
 */
export function migrateLegacyUploads(log = console.log) {
    const legacy = legacyUploadRoot();
    if (!legacy || !fs.existsSync(legacy)) return { moved: 0, root: UPLOAD_ROOT };
    let moved = 0;
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const from = path.join(dir, entry.name);
            if (entry.isDirectory()) { walk(from); continue; }
            const to = path.join(UPLOAD_ROOT, path.relative(legacy, from));
            if (fs.existsSync(to)) continue;
            fs.mkdirSync(path.dirname(to), { recursive: true });
            try { fs.renameSync(from, to); moved += 1; } catch { /* leave it where it is */ }
        }
    };
    walk(legacy);
    if (moved) log(`[uploads] moved ${moved} file(s) from server/uploads to ${path.relative(process.cwd(), UPLOAD_ROOT) || UPLOAD_ROOT}`);
    return { moved, root: UPLOAD_ROOT };
}

/** Absolute path of one stored asset, whichever kind it is. */
export function assetFilePath(kind, asset) {
    if (!asset || !asset.publicId) return null;
    if (kind === 'logo' || kind === 'photo') {
        const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[asset.mime] || 'png';
        return path.join(UPLOAD_ROOT, `${asset.publicId}.${ext}`);
    }
    return path.join(UPLOAD_ROOT, `${String(asset.publicId).replace(/\.pdf$/i, '')}.pdf`);
}

const cloudName = () => process.env.CLOUDINARY_CLOUD_NAME || '';
const apiKey = () => process.env.CLOUDINARY_API_KEY || '';
const apiSecret = () => process.env.CLOUDINARY_API_SECRET || '';

export const resumeMode = () => (cloudName() && apiKey() && apiSecret() ? 'cloudinary' : 'local');

// Reported by the public health endpoint, so it carries the mode and the shape of the
// key, never the bucket, the cloud name or the folder on disk.
export function resumeStorageInfo() {
  return {
    mode: resumeMode(),
    path: 'tenantId/resumes/<uuid>',
  };
}

const sha1 = (value) => createHash('sha1').update(value).digest('hex');
/** The on-disk file name for an asset id, always exactly one .pdf. */
const cacheName = (id) => `${String(id).replace(/\.pdf$/i, '')}.pdf`;
const signature = (params) => sha1(
    Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('&') + apiSecret(),
);

/** Stores a PDF and returns what the student record keeps. */
async function putPdf(buffer, { tenantId, filename, folder }) {
  const publicId = `${tenantId}/${folder}/${randomUUID()}`;
  const safeName = String(filename || 'document.pdf').replace(/[^A-Za-z0-9._-]/g, '_').slice(-80);
  if (resumeMode() === 'cloudinary') {
    const timestamp = Math.floor(Date.now() / 1000);
    // Public raw asset: the stored secure_url is readable by the server without a
    // signature. Delivery to people still goes through /api/v1/resumes, which checks
    // who may read the resume and streams the bytes as application/pdf.
    const params = { public_id: publicId, timestamp };
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: 'application/pdf' }), safeName);
    form.append('public_id', publicId);
    form.append('timestamp', String(timestamp));
    form.append('api_key', apiKey());
    form.append('signature', signature(params));
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName()}/raw/upload`, { method: 'POST', body: form });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.public_id) {
      throw new Error(`Cloudinary upload failed: ${body.error?.message || response.status}`);
    }
    // Nothing is written to this machine in Cloudinary mode: the file lives in
    // Cloudinary, and the view route streams it from there with a signed request.
    // That way replacing or moving the project folder can never lose a resume.
    return { provider: 'cloudinary', publicId: body.public_id, url: body.secure_url || null, filename: safeName, bytes: buffer.length };
  }
  const stored = `${path.basename(publicId)}.pdf`;
  const localDir = path.join(UPLOAD_ROOT, tenantId, folder);
  fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, stored), buffer);
  return { provider: 'local', publicId, url: `/uploads/${tenantId}/${folder}/${stored}`, filename: safeName, bytes: buffer.length };
}

export function putResume(buffer, options) { return putPdf(buffer, { ...options, folder: 'resumes' }); }
export function putMarksheet(buffer, options) { return putPdf(buffer, { ...options, folder: 'marksheets' }); }

/** The delivery URL of a Cloudinary resume; null when it is on disk. */
export function signedResumeUrl(asset) {
  if (!asset || asset.provider !== 'cloudinary') return null;
  if (asset.url) return asset.url;
  return `https://res.cloudinary.com/${cloudName()}/raw/upload/${asset.publicId}`;
}

/**
 * The API endpoint that returns the file's bytes with api_key + signature.
 * Cloudinary blocks plain CDN delivery of raw files on accounts with restricted
 * access ("deny or ACL failure", 401), so the server reads the bytes from here
 * and streams them to the browser itself.
 */
export function resumeDownloadUrl(asset, type = 'upload') {
  if (!asset || asset.provider !== 'cloudinary') return null;
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: asset.publicId, timestamp, type };
  const query = new URLSearchParams({ ...params, api_key: apiKey(), signature: signature(params) });
  return `https://api.cloudinary.com/v1_1/${cloudName()}/raw/download?${query.toString()}`;
}

/** Absolute path of a locally stored resume, or null. */
export function localResumePath(asset) {
  if (!asset || asset.provider !== 'local' || !asset.publicId) return null;
  const file = path.join(UPLOAD_ROOT, `${asset.publicId}.pdf`);
  return fs.existsSync(file) ? file : null;
}

/** The on-disk copy of a resume, whichever provider holds the record. */
export function cachedResumePath(asset) {
  if (!asset || !asset.publicId) return null;
  const file = path.join(UPLOAD_ROOT, cacheName(asset.publicId));
  return fs.existsSync(file) ? file : null;
}

/** Removes the stored asset so a replace or delete leaves nothing behind. */
export async function removeResume(asset) {
  if (!asset) return;
  const cached = cachedResumePath(asset);
  if (cached) fs.rmSync(cached, { force: true });
  if (asset.provider === 'cloudinary') {
    if (!cloudName() || !apiKey() || !apiSecret()) return;
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { public_id: asset.publicId, timestamp, invalidate: 'true' };
    const form = new FormData();
    Object.entries(params).forEach(([key, value]) => form.append(key, String(value)));
    form.append('api_key', apiKey());
    form.append('signature', signature(params));
    await fetch(`https://api.cloudinary.com/v1_1/${cloudName()}/raw/destroy`, { method: 'POST', body: form }).catch(() => null);
    return;
  }
  const file = localResumePath(asset);
  if (file) fs.rmSync(file, { force: true });
}

/** True when the bytes really start with a PDF header. */
export const looksLikePdf = (buffer) => !!buffer && buffer.length > 4 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';

// ---------------------------------------------------------------- college logos
// A college logo goes through this same module as a resume: Cloudinary when its
// keys are in server/.env, local disk otherwise. One upload path, two asset kinds.
// A logo is public (it is drawn on the marketing page and to every role), so the
// Cloudinary copy is a public image rather than an authenticated raw asset.
const LOGO_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const LOGO_LIMIT = 1024 * 1024;

export const logoMode = () => resumeMode();

export function logoStorageInfo() {
    return {
        mode: logoMode(),
        path: 'tenantId/logos/<uuid>.<ext>',
        types: Object.keys(LOGO_TYPES),
        limitBytes: LOGO_LIMIT,
    };
}

/** True when the bytes start with the magic number of the type they claim. */
export function looksLikeLogo(buffer, mime) {
    if (!buffer || buffer.length < 12) return false;
    const head = buffer.subarray(0, 12);
    if (mime === 'image/png') return head.subarray(0, 8).toString('latin1') === '\x89PNG\r\n\x1a\n';
    if (mime === 'image/jpeg') return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (mime === 'image/webp') return head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP';
    return false;
}

/** Uploads one logo and returns what the college record keeps. */
export async function putLogo(buffer, { tenantId, filename, mime }) {
    const ext = LOGO_TYPES[mime] || 'png';
    const publicId = `${tenantId}/logos/${randomUUID()}`;
    const safeName = String(filename || `logo.${ext}`).replace(/[^A-Za-z0-9._-]/g, '_').slice(-80);
    if (logoMode() === 'cloudinary') {
        const timestamp = Math.floor(Date.now() / 1000);
        const params = { public_id: publicId, timestamp };
        const form = new FormData();
        form.append('file', new Blob([buffer], { type: mime }), safeName);
        form.append('public_id', publicId);
        form.append('timestamp', String(timestamp));
        form.append('api_key', apiKey());
        form.append('signature', signature(params));
        const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName()}/image/upload`, { method: 'POST', body: form });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.public_id) {
            throw new Error(`Cloudinary upload failed: ${body.error?.message || response.status}`);
        }
        return { provider: 'cloudinary', publicId: body.public_id, url: body.secure_url || null, filename: safeName, bytes: buffer.length, mime };
    }
    const dir = path.join(UPLOAD_ROOT, tenantId, 'logos');
    fs.mkdirSync(dir, { recursive: true });
    const stored = `${path.basename(publicId)}.${ext}`;
    fs.writeFileSync(path.join(dir, stored), buffer);
    return { provider: 'local', publicId, url: `/uploads/${tenantId}/logos/${stored}`, filename: safeName, bytes: buffer.length, mime };
}

/** Where the browser should load the logo from, or null when there is none. */
export function logoHref(tenant) {
    const logo = tenant?.settings?.branding?.logo;
    if (!logo) return null;
    // The URL carries the upload time, so a replaced logo is a different URL and the
    // browser cannot keep showing the old image from its cache.
    const stamp = Date.parse(logo.uploadedAt || logo.createdAt || '');
    return `/api/v1/logos/${tenant.id}${Number.isFinite(stamp) && stamp ? `?v=${stamp}` : ''}`;
}

/** Absolute path of a locally stored logo, or null. */
export function localLogoPath(asset) {
    if (!asset || asset.provider !== 'local' || !asset.publicId) return null;
    const ext = LOGO_TYPES[asset.mime] || 'png';
    const file = path.join(UPLOAD_ROOT, `${asset.publicId}.${ext}`);
    return fs.existsSync(file) ? file : null;
}

// ---------------------------------------------------------------- profile photos
// A person's photo rides the same module as a resume and a college logo: Cloudinary
// when its keys are in server/.env, local disk otherwise. Same image types and the
// same 1 MB ceiling as the college mark, so a photo is never a heavier upload than
// the logo. The browser crops to a square before sending, so nothing here has to
// guess at a shape.
const PHOTO_TYPES = LOGO_TYPES;
export const PHOTO_LIMIT = LOGO_LIMIT;
export const looksLikePhoto = looksLikeLogo;

export function photoStorageInfo() {
    return {
        mode: logoMode(),
        path: 'tenantId/photos/<uuid>.<ext>',
        types: Object.keys(PHOTO_TYPES),
        limitBytes: PHOTO_LIMIT,
    };
}

/** Uploads one profile photo and returns what the user record keeps. */
export async function putPhoto(buffer, { tenantId, filename, mime }) {
    const ext = PHOTO_TYPES[mime] || 'png';
    const folder = `${tenantId || 'shared'}/photos`;
    const publicId = `${folder}/${randomUUID()}`;
    const safeName = String(filename || `photo.${ext}`).replace(/[^A-Za-z0-9._-]/g, '_').slice(-80);
    if (logoMode() === 'cloudinary') {
        const timestamp = Math.floor(Date.now() / 1000);
        const params = { public_id: publicId, timestamp };
        const form = new FormData();
        form.append('file', new Blob([buffer], { type: mime }), safeName);
        form.append('public_id', publicId);
        form.append('timestamp', String(timestamp));
        form.append('api_key', apiKey());
        form.append('signature', signature(params));
        const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName()}/image/upload`, { method: 'POST', body: form });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.public_id) {
            throw new Error(`Cloudinary upload failed: ${body.error?.message || response.status}`);
        }
        return { provider: 'cloudinary', publicId: body.public_id, url: body.secure_url || null, filename: safeName, bytes: buffer.length, mime };
    }
    const dir = path.join(UPLOAD_ROOT, folder);
    fs.mkdirSync(dir, { recursive: true });
    const stored = `${path.basename(publicId)}.${ext}`;
    fs.writeFileSync(path.join(dir, stored), buffer);
    return { provider: 'local', publicId, url: `/uploads/${folder}/${stored}`, filename: safeName, bytes: buffer.length, mime };
}

/**
 * Where the browser loads a person's photo from, or null when there is none. The
 * URL is always this API's own path, never a provider URL, so no bucket, folder or
 * cloud name reaches the client.
 */
export function photoHref(user) {
    const photo = user?.photo;
    if (!photo || !user?.id) return null;
    const stamp = Date.parse(photo.uploadedAt || photo.createdAt || '');
    return `/api/v1/photos/${user.id}${Number.isFinite(stamp) && stamp ? `?v=${stamp}` : ''}`;
}

/** Absolute path of a locally stored photo, or null. */
export function localPhotoPath(asset) {
    if (!asset || asset.provider !== 'local' || !asset.publicId) return null;
    const ext = PHOTO_TYPES[asset.mime] || 'png';
    const file = path.join(UPLOAD_ROOT, `${asset.publicId}.${ext}`);
    return fs.existsSync(file) ? file : null;
}

const SEED_PHOTO_ROOT = path.resolve(__dirname, '../seed-assets/photos');

/** A demo photo ships in the repo rather than in the uploads folder. */
export function seedPhotoPath(asset) {
    if (!asset || asset.provider !== 'seed' || !asset.file) return null;
    const file = path.join(SEED_PHOTO_ROOT, path.basename(asset.file));
    return fs.existsSync(file) ? file : null;
}

/** Removes the stored photo so a replace or a delete leaves nothing behind. */
export async function removePhoto(asset) {
    if (!asset) return;
    if (asset.provider === 'cloudinary') {
        if (!cloudName() || !apiKey() || !apiSecret()) return;
        const timestamp = Math.floor(Date.now() / 1000);
        const params = { public_id: asset.publicId, timestamp, invalidate: 'true' };
        const form = new FormData();
        Object.entries(params).forEach(([key, value]) => form.append(key, String(value)));
        form.append('api_key', apiKey());
        form.append('signature', signature(params));
        await fetch(`https://api.cloudinary.com/v1_1/${cloudName()}/image/destroy`, { method: 'POST', body: form }).catch(() => null);
        return;
    }
    const file = localPhotoPath(asset);
    if (file) fs.rmSync(file, { force: true });
}

/**
 * The bytes of a stored photo, whichever provider holds it. Cloudinary assets are
 * read here rather than redirected to, so the response the browser gets never names
 * the cloud.
 */
export async function photoBytes(asset) {
    if (!asset) return null;
    if (asset.provider === 'seed') {
        const file = seedPhotoPath(asset);
        return file ? { buffer: fs.readFileSync(file), mime: asset.mime || 'image/png' } : null;
    }
    if (asset.provider === 'cloudinary') {
        if (!cloudName()) return null;
        const url = asset.url || `https://res.cloudinary.com/${cloudName()}/image/upload/${asset.publicId}`;
        const response = await fetch(url).catch(() => null);
        if (!response || !response.ok) return null;
        const buffer = Buffer.from(await response.arrayBuffer());
        return { buffer, mime: asset.mime || response.headers.get('content-type') || 'image/png' };
    }
    const file = localPhotoPath(asset);
    return file ? { buffer: fs.readFileSync(file), mime: asset.mime || 'image/png' } : null;
}

const SEED_LOGO_ROOT = path.resolve(__dirname, '../seed-assets/logos');

/** A seeded college ships its logo in the repo rather than in the uploads folder. */
export function seedLogoPath(asset) {
    if (!asset || asset.provider !== 'seed' || !asset.file) return null;
    const file = path.join(SEED_LOGO_ROOT, path.basename(asset.file));
    return fs.existsSync(file) ? file : null;
}

/** Removes the stored logo so a replace or delete leaves nothing behind. */
export async function removeLogo(asset) {
    if (!asset) return;
    if (asset.provider === 'cloudinary') {
        if (!cloudName() || !apiKey() || !apiSecret()) return;
        const timestamp = Math.floor(Date.now() / 1000);
        const params = { public_id: asset.publicId, timestamp, invalidate: 'true' };
        const form = new FormData();
        Object.entries(params).forEach(([key, value]) => form.append(key, String(value)));
        form.append('api_key', apiKey());
        form.append('signature', signature(params));
        await fetch(`https://api.cloudinary.com/v1_1/${cloudName()}/image/destroy`, { method: 'POST', body: form }).catch(() => null);
        return;
    }
    const file = localLogoPath(asset);
    if (file) fs.rmSync(file, { force: true });
}
