import { Injectable, signal } from '@angular/core';

/* A wait shorter than this never shows anything, so a fast page does not blink. */
const SHOW_AFTER_MS = 180;
/* Once it is up it stays up long enough to read, so it never flashes for a frame. */
const MIN_VISIBLE_MS = 420;

/**
 * Tracks how many things the page is waiting on (an HTTP call, a route chunk) and turns
 * that into one signal the loader and the top bar read. Two rules keep it calm: nothing
 * shows for the first 180ms, and once shown it stays for at least 420ms.
 */
@Injectable({ providedIn: 'root' })
export class LoadingService {
    private readonly pending = signal(0);
    private readonly visibleState = signal(false);
    private showTimer: ReturnType<typeof setTimeout> | null = null;
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    private shownAt = 0;

    readonly visible = this.visibleState.asReadonly();

    start(): void {
        this.pending.update((n) => n + 1);
        if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
        if (this.visibleState() || this.showTimer) return;
        this.showTimer = setTimeout(() => {
            this.showTimer = null;
            this.shownAt = Date.now();
            this.visibleState.set(true);
        }, SHOW_AFTER_MS);
    }

    stop(): void {
        this.pending.update((n) => Math.max(0, n - 1));
        if (this.pending() > 0) return;
        if (this.showTimer) { clearTimeout(this.showTimer); this.showTimer = null; }
        if (!this.visibleState() || this.hideTimer) return;
        const left = MIN_VISIBLE_MS - (Date.now() - this.shownAt);
        this.hideTimer = setTimeout(() => {
            this.hideTimer = null;
            if (this.pending() === 0) this.visibleState.set(false);
        }, Math.max(0, left));
    }

    /** Keep the loader up for the length of one promise, however it ends. */
    async wrap<T>(work: Promise<T>): Promise<T> {
        this.start();
        try { return await work; } finally { this.stop(); }
    }
}
