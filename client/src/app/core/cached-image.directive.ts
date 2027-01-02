import { Directive, ElementRef, Input, OnChanges, inject } from '@angular/core';
import { AssetCacheService, CachedKind } from './asset-cache.service';

/**
 * An <img> that reads through the device cache first.
 *
 * Used for files that live behind an API path (the college logo today): the cached
 * copy is used while it is fresh, the server is asked otherwise, and if neither
 * works the image simply keeps the alt text instead of showing a broken icon.
 */
@Directive({
    selector: 'img[appCachedImage]',
    host: { '(error)': 'onError()' },
})
export class CachedImageDirective implements OnChanges {
    private readonly cache = inject(AssetCacheService);
    private readonly el = inject(ElementRef<HTMLImageElement>);

    /** The remote path, as the API returned it. */
    @Input('appCachedImage') url: string | null = null;
    @Input() cachedKind: CachedKind = 'logo';

    ngOnChanges(): void {
        const raw = this.url;
        if (!raw) return;
        const owner = this.cache.ownerOf(raw);
        this.cache.url(this.cachedKind, owner, raw).then((href) => {
            if (href) this.el.nativeElement.src = href;
            else this.el.nativeElement.removeAttribute('src');
        });
    }

    /** A stale or missing file is not an error worth showing: drop back to the alt. */
    onError(): void {
        this.el.nativeElement.removeAttribute('src');
    }
}
