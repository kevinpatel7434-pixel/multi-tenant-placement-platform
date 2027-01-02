import { Component, input } from '@angular/core';

/**
 * The waiting screen. Three steps climbing to a graduation cap, drawn in the app's own
 * colours: the same shape the placement board uses for progress, so the wait already
 * looks like the product. The steps fill one after another while the page loads.
 *
 * <app-brand-loader />                 inline block
 * <app-brand-loader [overlay]="true" /> full screen, on the page background
 */
@Component({
    selector: 'app-brand-loader',
    template: `
        <div class="bl" [class.bl--overlay]="overlay()" role="status" aria-live="polite">
            <svg class="bl-mark" viewBox="0 0 64 64" aria-hidden="true">
                <defs>
                    <linearGradient [attr.id]="gradId" x1="0" y1="1" x2="1" y2="0">
                        <stop offset="0" stop-color="currentColor" stop-opacity=".55" />
                        <stop offset="1" stop-color="currentColor" />
                    </linearGradient>
                </defs>
                <rect x="1" y="1" width="62" height="62" rx="14" class="bl-tile" />
                <!-- three steps, each a rung of the climb -->
                <rect class="bl-step bl-step-1" x="13" y="42" width="11" height="9" rx="2.5" [attr.fill]="'url(#' + gradId + ')'" />
                <rect class="bl-step bl-step-2" x="26.5" y="34" width="11" height="17" rx="2.5" [attr.fill]="'url(#' + gradId + ')'" />
                <rect class="bl-step bl-step-3" x="40" y="26" width="11" height="25" rx="2.5" [attr.fill]="'url(#' + gradId + ')'" />
                <!-- the cap waiting at the top of the climb -->
                <g class="bl-cap">
                    <path d="M32 10.5 50 18l-18 7.5L14 18z" fill="currentColor" />
                    <path d="M22 21.5v6.2c0 2.6 4.5 4.3 10 4.3s10-1.7 10-4.3v-6.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
                    <path d="M50 18v8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                </g>
            </svg>
            <div class="bl-text">
                <strong>Campus Placement</strong>
                <span>{{ label() }}</span>
            </div>
            <div class="bl-bar" aria-hidden="true"><i></i></div>
        </div>
    `,
    styles: [`
        .bl { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 34px 20px; color: var(--cpp-accent); }
        .bl--overlay {
            position: fixed; inset: 0; z-index: 90; justify-content: center;
            background: color-mix(in srgb, var(--cpp-canvas) 92%, transparent);
            backdrop-filter: blur(3px);
        }
        .bl-mark { width: 60px; height: 60px; color: var(--cpp-accent); }
        .bl-tile { fill: var(--cpp-accent-soft); stroke: color-mix(in srgb, var(--cpp-accent) 18%, transparent); }
        .bl-text { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
        .bl-text strong { font-size: 14.5px; letter-spacing: .01em; color: var(--cpp-ink); }
        .bl-text span { font-size: 12.5px; color: var(--cpp-ink-3); }
        .bl-bar { width: 132px; height: 3px; border-radius: 999px; background: color-mix(in srgb, var(--cpp-accent) 16%, transparent); overflow: hidden; }
        .bl-bar i { display: block; width: 42%; height: 100%; border-radius: 999px; background: var(--cpp-accent); animation: blSlide 1.15s ease-in-out infinite; }

        .bl-step, .bl-cap { transform-box: fill-box; transform-origin: center bottom; }
        .bl-step-1 { animation: blFill 1.5s ease-in-out infinite; }
        .bl-step-2 { animation: blFill 1.5s ease-in-out .18s infinite; }
        .bl-step-3 { animation: blFill 1.5s ease-in-out .36s infinite; }
        .bl-cap { animation: blBob 1.5s ease-in-out infinite; }

        @keyframes blSlide { 0% { transform: translateX(-110%); } 100% { transform: translateX(340%); } }
        @keyframes blFill { 0%, 100% { opacity: .38; } 45% { opacity: 1; } }
        @keyframes blBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.6px); } }

        @media (prefers-reduced-motion: reduce) {
            .bl-bar i, .bl-step, .bl-cap { animation: none; }
            .bl-bar i { width: 100%; opacity: .55; }
        }
    `],
})
export class BrandLoaderComponent {
    readonly overlay = input(false);
    readonly label = input('Getting your page ready');
    readonly gradId = 'bl-grad-' + Math.random().toString(36).slice(2, 8);
}
