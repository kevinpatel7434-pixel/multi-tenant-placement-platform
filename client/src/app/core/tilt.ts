import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/**
 * Pointer-following tilt for cards, as in the "Floating Tilt" reference
 * (Jan 1, 2027). The element reads --tilt-x/--tilt-y and --tilt-mx/--tilt-my,
 * which styles.css turns into a small 3D rotation plus a light sheen.
 */
@Directive({ selector: '[appTilt]' })
export class TiltDirective {
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    @HostListener('pointermove', ['$event'])
    move(event: PointerEvent): void {
        const el = this.host.nativeElement;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (event.clientX - rect.left) / rect.width - 0.5;
        const py = (event.clientY - rect.top) / rect.height - 0.5;
        el.style.setProperty('--tilt-x', `${(-py * 11).toFixed(2)}deg`);
        el.style.setProperty('--tilt-y', `${(px * 13).toFixed(2)}deg`);
        el.style.setProperty('--tilt-mx', `${((px + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty('--tilt-my', `${((py + 0.5) * 100).toFixed(1)}%`);
    }

    @HostListener('pointerleave')
    reset(): void {
        const el = this.host.nativeElement;
        el.style.setProperty('--tilt-x', '0deg');
        el.style.setProperty('--tilt-y', '0deg');
        el.style.setProperty('--tilt-mx', '50%');
        el.style.setProperty('--tilt-my', '50%');
    }
}
