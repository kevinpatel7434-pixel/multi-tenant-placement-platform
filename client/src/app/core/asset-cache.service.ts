import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';

/**
 * A small, self-expiring cache for the three files a person keeps coming back to:
 * their college logo, profile photos and resume PDFs.
 *
 * Everything lives in IndexedDB on this device, never in the project folder. Each
 * entry carries the moment it was cached, and an entry older than 24 hours is deleted
 * the next time the app opens, so a device that has not seen the site for a day goes
 * back to the server for a fresh copy. Signing out does not clear it: coming straight
 * back should be instant.
 *
 * The cache is only ever a shortcut. Every read has a network path behind it, and any
 * failure (no IndexedDB, private mode, quota, a corrupt blob, an offline fetch) falls
 * through to the server instead of breaking the page.
 */

export type CachedKind = 'photo' | 'logo' | 'resume';

const DB_NAME = 'cpp-assets';
const DB_VERSION = 1;
const STORE = 'assets';

/** How long a cached file stays usable without the site being opened. */
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface Row {
    key: string;
    viewer: string;
    kind: CachedKind;
    owner: string;
    blob: Blob;
    mime: string;
    cachedAt: number;
}

export interface SweepResult { deleted: number; kept: number }

@Injectable({ providedIn: 'root' })
export class AssetCacheService {
    private readonly auth = inject(AuthService);

    private dbPromise: Promise<IDBDatabase | null> | null = null;
    /** key -> object URL for this tab, so one photo used in five places is one blob. */
    private readonly live = new Map<string, string>();
    /** key -> in-flight fetch, so ten avatars asking for the same photo fetch it once. */
    private readonly pending = new Map<string, Promise<string | null>>();

    // ------------------------------------------------------------------ IndexedDB

    private open(): Promise<IDBDatabase | null> {
        if (this.dbPromise) return this.dbPromise;
        this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
            try {
                if (typeof indexedDB === 'undefined' || !indexedDB) return resolve(null);
                const request = indexedDB.open(DB_NAME, DB_VERSION);
                request.onupgradeneeded = () => {
                    const db = request.result;
                    if (!db.objectStoreNames.contains(STORE)) {
                        const store = db.createObjectStore(STORE, { keyPath: 'key' });
                        store.createIndex('cachedAt', 'cachedAt');
                    }
                };
                request.onsuccess = () => resolve(request.result);
                // Private mode, a blocked upgrade or a missing API all mean "no cache".
                request.onerror = () => resolve(null);
                request.onblocked = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
        return this.dbPromise;
    }

    private async read(key: string): Promise<Row | null> {
        const db = await this.open();
        if (!db) return null;
        return new Promise<Row | null>((resolve) => {
            try {
                const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
                request.onsuccess = () => resolve((request.result as Row) || null);
                request.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    }

    private async write(row: Row): Promise<boolean> {
        const db = await this.open();
        if (!db) return false;
        return new Promise<boolean>((resolve) => {
            try {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).put(row);
                tx.oncomplete = () => resolve(true);
                // A full disk is not an error the page should ever see.
                tx.onerror = () => resolve(false);
                tx.onabort = () => resolve(false);
            } catch {
                resolve(false);
            }
        });
    }

    private async remove(key: string): Promise<void> {
        const db = await this.open();
        if (!db) return;
        await new Promise<void>((resolve) => {
            try {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).delete(key);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
                tx.onabort = () => resolve();
            } catch {
                resolve();
            }
        });
    }

    private async rows(): Promise<Row[]> {
        const db = await this.open();
        if (!db) return [];
        return new Promise<Row[]>((resolve) => {
            try {
                const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
                request.onsuccess = () => resolve((request.result as Row[]) || []);
                request.onerror = () => resolve([]);
            } catch {
                resolve([]);
            }
        });
    }

    // ------------------------------------------------------------------ the rules

    /**
     * Waits for the signed-in identity before anything is keyed. On a fresh page the
     * session resolves a moment after the first render, and an avatar that asked too
     * early would otherwise key itself to "anon" and miss its own cached copy.
     */
    private viewerReady(): Promise<void> {
        if (this.auth.user() || !this.auth.token()) return Promise.resolve();
        return new Promise<void>((resolve) => {
            const started = Date.now();
            const tick = (): void => {
                if (this.auth.user() || Date.now() - started > 2500) resolve();
                else setTimeout(tick, 25);
            };
            tick();
        });
    }

    /** The signed-in person owns the cache on this device; signed-out pages share one bucket. */
    private viewer(): string {
        return this.auth.user()?.id || 'anon';
    }

    private keyFor(kind: CachedKind, owner: string): string {
        return `${this.viewer()}|${kind}|${owner}`;
    }

    /** True when the entry is still inside its 24 hours and actually holds bytes. */
    private usable(row: Row | null, now = Date.now()): boolean {
        if (!row) return false;
        if (!row.blob || typeof row.blob.size !== 'number' || row.blob.size <= 0) return false;
        if (typeof row.cachedAt !== 'number' || !Number.isFinite(row.cachedAt)) return false;
        return now - row.cachedAt < CACHE_TTL_MS;
    }

    /**
     * A URL for one file: the cached copy when it is fresh, the network otherwise.
     * Resolves null when neither worked, so the caller can draw its own fallback.
     */
    async url(kind: CachedKind, owner: string, remoteUrl: string, options: { auth?: boolean } = {}): Promise<string | null> {
        if (!remoteUrl) return null;
        await this.viewerReady();
        const key = this.keyFor(kind, owner);
        const held = this.live.get(key);
        if (held) return held;
        const inflight = this.pending.get(key);
        if (inflight) return inflight;

        const work = (async (): Promise<string | null> => {
            // The stamp in the URL is the server's current version. Anything cached
            // under an older stamp for the same file is deleted first, so a replaced
            // photo is never even a candidate.
            await this.dropStale(kind, owner);
            const row = await this.read(key);
            if (row && this.usable(row)) {
                const href = URL.createObjectURL(row.blob);
                this.live.set(key, href);
                return href;
            }
            // Present but expired or unreadable: drop it before anything else, so a
            // stale photo can never be rendered while the fresh one is on its way.
            if (row) await this.remove(key);

            const fetched = await this.fetchBlob(remoteUrl, !!options.auth);
            if (!fetched) return null;
            const stored = await this.write({
                key, viewer: this.viewer(), kind, owner,
                blob: fetched, mime: fetched.type || 'application/octet-stream', cachedAt: Date.now(),
            });
            if (!stored) return null;
            const href = URL.createObjectURL(fetched);
            this.live.set(key, href);
            return href;
        })();

        this.pending.set(key, work);
        try { return await work; } finally { this.pending.delete(key); }
    }

    private async fetchBlob(url: string, withAuth: boolean): Promise<Blob | null> {
        try {
            const headers: Record<string, string> = {};
            const token = this.auth.token();
            if (withAuth && token) headers['Authorization'] = `Bearer ${token}`;
            const response = await fetch(url, { headers });
            if (!response.ok) return null;
            const blob = await response.blob();
            return blob && blob.size > 0 ? blob : null;
        } catch {
            return null;
        }
    }

    /**
     * The cache key for one file: the id in its API path plus the stamp the API puts
     * on it. A replaced photo or logo carries a new stamp, so it is a different entry
     * and the old picture cannot come back from the cache.
     */
    ownerOf(url: string, fallback = ''): string {
        const path = /\/photos\/([^/?#]+)/.exec(url) || /\/logos\/([^/?#]+)/.exec(url) || /\/resumes\/([^/?#]+)/.exec(url);
        const id = path ? path[1] : (fallback || url);
        const stamp = /[?&]v=([^&]+)/.exec(url);
        return stamp ? `${id}@${stamp[1]}` : id;
    }

    /**
     * Deletes every cached copy of one file that carries a different version stamp.
     * The server's stamp is the only truth: when it moves on, the old picture is not
     * merely unused, it is gone from the device before anything is drawn.
     */
    private async dropStale(kind: CachedKind, owner: string): Promise<void> {
        const id = owner.split('@')[0];
        const keep = this.keyFor(kind, owner);
        const all = await this.rows();
        for (const row of all) {
            if (row.kind !== kind) continue;
            if (row.owner !== id && !row.owner.startsWith(`${id}@`)) continue;
            if (row.key === keep) continue;
            await this.remove(row.key);
            const href = this.live.get(row.key);
            if (href) { URL.revokeObjectURL(href); this.live.delete(row.key); }
        }
    }

    /**
     * Writes bytes this session already holds straight into the cache, so a photo
     * someone just uploaded is drawn from the device on the very next render instead
     * of waiting for a round trip.
     */
    async putNow(kind: CachedKind, owner: string, blob: Blob, mime = ''): Promise<void> {
        if (!blob || !blob.size) return;
        await this.viewerReady();
        await this.dropStale(kind, owner);
        await this.write({
            key: this.keyFor(kind, owner), viewer: this.viewer(), kind, owner,
            blob, mime: mime || blob.type || 'application/octet-stream', cachedAt: Date.now(),
        });
        const old = this.live.get(this.keyFor(kind, owner));
        if (old) { URL.revokeObjectURL(old); this.live.delete(this.keyFor(kind, owner)); }
    }

    /** Forgets every cached copy of one file, whatever its stamp (a delete). */
    async dropOwner(kind: CachedKind, ownerId: string): Promise<void> {
        await this.viewerReady();
        await this.dropStale(kind, `${ownerId}@none`);
        await this.remove(this.keyFor(kind, ownerId));
    }

    /** The resume PDF for a student, from the device when it is fresh. */
    resumeUrl(studentId: string, stamp = ''): Promise<string | null> {
        const owner = stamp ? `${studentId}@${stamp}` : studentId;
        return this.url('resume', owner, `/api/v1/resumes/${studentId}`, { auth: true });
    }

    /**
     * Deletes everything past its 24 hours, plus anything whose bytes did not survive
     * (an interrupted write, a cleared quota, a corrupt record). Called once when the
     * app opens, which is exactly the "not opened on this device for a day" rule.
     */
    async sweep(): Promise<SweepResult> {
        const now = Date.now();
        const all = await this.rows();
        let deleted = 0;
        for (const row of all) {
            if (!this.usable(row, now)) {
                await this.remove(row.key);
                deleted += 1;
            }
        }
        return { deleted, kept: all.length - deleted };
    }

    /** Test and recovery hook: forget one entry and any object URL handed out for it. */
    async forget(kind: CachedKind, owner: string): Promise<void> {
        const key = this.keyFor(kind, owner);
        await this.remove(key);
        const href = this.live.get(key);
        if (href) { URL.revokeObjectURL(href); this.live.delete(key); }
    }
}
