import { Component, input } from '@angular/core';

/**
 * The product mark: three steps climbing to a graduation cap. One shape, used at every size the
 * product needs it: the header, the login and register screens, the boot screen, the page loader
 * and the browser tab. Drawn in `currentColor`, so it takes the accent of whatever theme it sits in.
 *
 * <app-brand-mark [size]="32" />
 */
@Component({
    selector: 'app-brand-mark',
    template: `
        <svg class="bm" [attr.width]="size()" [attr.height]="size()" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
            <rect class="bm-b1" x="6" y="30" width="9" height="11" rx="2.4" />
            <rect class="bm-b2" x="19" y="24" width="9" height="17" rx="2.4" />
            <rect class="bm-b3" x="32" y="18" width="9" height="23" rx="2.4" />
            <path class="bm-cap" d="M23.5 5 8 11.5l15.5 6.5L39 11.5 23.5 5Z" />
            <path class="bm-capbody" d="M13 15v5.6c0 2.7 4.7 4.9 10.5 4.9S34 23.3 34 20.6V15l-10.5 4.4L13 15Z" />
        </svg>
    `,
    styles: [`
        :host { display: inline-flex; flex: 0 0 auto; }
        .bm { display: block; color: var(--cpp-accent); overflow: visible; }
        .bm-b1 { fill: currentColor; opacity: .45; }
        .bm-b2 { fill: currentColor; opacity: .72; }
        .bm-b3 { fill: currentColor; }
        .bm-cap { fill: currentColor; }
        .bm-capbody { fill: currentColor; opacity: .55; }
    `],
})
export class BrandMarkComponent {
    readonly size = input(32);
}
