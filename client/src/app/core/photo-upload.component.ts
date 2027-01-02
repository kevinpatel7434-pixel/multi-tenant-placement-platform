import { Component, Input, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService, errorText } from './api.service';
import { AssetCacheService } from './asset-cache.service';
import { AuthService } from './auth.service';
import { AvatarComponent } from './avatar.component';

const MAX_BYTES = 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const SIDE = 512;

/**
 * The photo control every role's profile page uses: preview, upload, replace, remove.
 *
 * The browser crops to a square before anything leaves the page, so a wide or tall
 * picture is centred and cut rather than squeezed into a circle. The stored file is
 * at most 512x512 JPEG, which keeps it small in both storage modes.
 */
@Component({
    selector: 'app-photo-upload',
    imports: [AvatarComponent],
    template: `
        <div class="photo-row">
            <app-avatar [name]="name" [photo]="href()" [size]="84" />
            <div class="photo-body">
                <div class="photo-title">Profile photo</div>
                <div class="tiny muted">PNG, JPEG or WebP, up to 1 MB. Cropped square, so it never stretches.</div>
                @if (error()) { <div class="notice bad photo-notice">{{ error() }}</div> }
                @if (message()) { <div class="notice ok photo-notice">{{ message() }}</div> }
                <div class="photo-actions">
                    <button type="button" class="btn sm" (click)="fileInput.click()" [disabled]="busy()">
                        {{ busy() ? 'Saving...' : (href() ? 'Replace photo' : 'Upload photo') }}
                    </button>
                    @if (href()) {
                        <button type="button" class="btn danger sm" (click)="remove()" [disabled]="busy()">Remove</button>
                    }
                </div>
            </div>
        </div>
        <input #fileInput type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="pick($event)" />
    `,
    styles: [`
        .photo-row { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
        .photo-body { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
        .photo-title { font-weight: 700; }
        .photo-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
        .photo-notice { margin: 2px 0 0; padding: 6px 10px; }
    `],
})
export class PhotoUploadComponent {
    private readonly api = inject(ApiService);
    private readonly auth = inject(AuthService);
    private readonly cache = inject(AssetCacheService);

    @Input() name = '';
    /** The current photo href, so the control opens on what the person already has. */
    @Input() photoUrl: string | null = null;

    readonly current = signal<string | null>(null);
    readonly busy = signal(false);
    readonly error = signal('');
    readonly message = signal('');
    readonly href = computed(() => this.current() ?? this.photoUrl);

    ngOnInit(): void { this.current.set(this.photoUrl); }

    async pick(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0] || null;
        input.value = '';
        if (!file) return;
        this.error.set('');
        this.message.set('');
        if (!TYPES.includes(file.type)) { this.error.set('Choose a PNG, JPEG or WebP image.'); return; }
        if (file.size > MAX_BYTES) { this.error.set('That image is larger than 1 MB. Pick a smaller one.'); return; }
        this.busy.set(true);
        try {
            const square = await this.toSquare(file);
            const res = await firstValueFrom(this.api.uploadPhoto(square));
            // Write-through: the bytes this page already holds go into the device
            // cache under the new stamp before anything is drawn, so the new photo
            // appears at once and the old one is dropped in the same step.
            if (res.user?.photoUrl) await this.cache.putNow('photo', this.cache.ownerOf(res.user.photoUrl), square, 'image/jpeg');
            this.current.set(res.user?.photoUrl || null);
            this.auth.patchUser(res.user);
            this.busy.set(false);
            this.message.set('Profile photo saved.');
        } catch (err) {
            this.busy.set(false);
            this.error.set(err instanceof Error && !('error' in (err as object)) ? 'That image could not be read. Try another file.' : errorText(err));
        }
    }

    async remove(): Promise<void> {
        this.error.set('');
        this.message.set('');
        this.busy.set(true);
        try {
            const res = await firstValueFrom(this.api.deletePhoto());
            // A removed photo leaves nothing behind on the device either.
            if (res.user?.id) await this.cache.dropOwner('photo', res.user.id);
            this.current.set(null);
            this.auth.patchUser(res.user);
            this.busy.set(false);
            this.message.set('Profile photo removed. Your initials show instead.');
        } catch (err) {
            this.busy.set(false);
            this.error.set(errorText(err));
        }
    }

    /** Centre-crops to a square and re-encodes, so the stored photo is always square. */
    private async toSquare(file: File): Promise<File> {
        const bitmap = await this.load(file);
        const side = Math.min(bitmap.width, bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = SIDE;
        canvas.height = SIDE;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no canvas');
        ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
        if (!blob) throw new Error('no blob');
        return new File([blob], 'profile-photo.jpg', { type: 'image/jpeg' });
    }

    private load(file: File): Promise<ImageBitmap | HTMLImageElement> {
        if (typeof createImageBitmap === 'function') return createImageBitmap(file);
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
            img.src = url;
        });
    }
}
