import { Component, Input, computed, inject, signal } from '@angular/core';
import { AssetCacheService } from './asset-cache.service';

/**
 * One face, everywhere a person is identified.
 *
 * A photo when the person has one, initials when they do not, and the initials come
 * back if the image fails to load, so a broken or expired file never leaves an empty
 * circle. The host is sized by the caller and the image fills it with `object-fit:
 * cover`, so swapping a photo for initials (or the reverse) never moves the layout.
 */
@Component({
    selector: 'app-avatar',
    template: `
        @if (url()) {
            <img [src]="url()" [alt]="name || 'Profile photo'" (error)="failed.set(true)" />
        } @else {
            <span class="ini">{{ initials() }}</span>
        }
    `,
    styles: [`
        :host {
            display: inline-grid;
            place-items: center;
            flex: 0 0 auto;
            overflow: hidden;
            background: var(--cpp-accent-soft);
            color: var(--cpp-accent);
            font-weight: 700;
            line-height: 1;
            letter-spacing: .01em;
            user-select: none;
        }
        img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .ini { transform: translateY(.5px); }
    `],
    host: {
        '[style.width.px]': 'size',
        '[style.height.px]': 'size',
        '[style.font-size.px]': 'size * 0.38',
        '[style.border-radius]': 'radius',
    },
})
export class AvatarComponent {
    @Input() name = '';
    @Input() size = 34;
    @Input() radius = '50%';

    private readonly cache = inject(AssetCacheService);
    private readonly src = signal<string | null>(null);
    /** The device-cached blob URL for this photo, once it resolves. */
    private readonly cached = signal<string | null>(null);
    readonly failed = signal(false);

    @Input() set photo(value: string | null | undefined) {
        const raw = value || null;
        this.src.set(raw);
        this.cached.set(null);
        // A new photo is a new chance to load: clear the failure from the last one.
        this.failed.set(false);
        if (raw) this.resolve(raw);
    }

    /**
     * Cache first, server second. The initials show while this runs, so nothing waits
     * on the cache to paint, and a miss or a failure just leaves them in place.
     */
    private async resolve(raw: string): Promise<void> {
        const href = await this.cache.url('photo', this.cache.ownerOf(raw), raw);
        if (this.src() === raw) this.cached.set(href);
    }

    /**
     * Only a resolved URL is ever drawn. Pointing the <img> at the remote path first
     * would fetch the file twice on a first load and, worse, could paint a picture the
     * device should have thrown away; initials hold the space until the bytes are in.
     */
    readonly url = computed(() => (this.failed() ? null : this.cached()));
    readonly initials = computed(() => {
        const name = (this.name || '').trim();
        if (!name) return '?';
        return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
    });
}
