import { Directive, ElementRef, Renderer2, effect, inject, input } from '@angular/core';

/**
 * Puts a button into its waiting state: a small spinner before the label, the button
 * disabled so a second click cannot send the same thing twice, and `aria-busy` so a
 * screen reader says so.
 *
 *   <button class="btn" [appBusy]="busy()" (click)="save()">Save</button>
 */
@Directive({ selector: '[appBusy]' })
export class BusyDirective {
    private readonly host = inject(ElementRef<HTMLElement>);
    private readonly renderer = inject(Renderer2);
    readonly appBusy = input(false);

    constructor() {
        effect(() => {
            const busy = this.appBusy();
            const el = this.host.nativeElement as HTMLButtonElement;
            this.renderer.setAttribute(el, 'aria-busy', busy ? 'true' : 'false');
            if (busy) this.renderer.addClass(el, 'is-busy');
            else this.renderer.removeClass(el, 'is-busy');
            if ('disabled' in el) el.disabled = busy;
        });
    }
}
