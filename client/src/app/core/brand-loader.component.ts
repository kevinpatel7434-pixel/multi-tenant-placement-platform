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
            <svg class="bl-mark" viewBox="0 0 48 48" aria-hidden="true">
                <rect class="bl-step bl-step-1" x="6" y="30" width="9" height="11" rx="2.4" fill="currentColor" />
                <rect class="bl-step bl-step-2" x="19" y="24" width="9" height="17" rx="2.4" fill="currentColor" />
                <rect class="bl-step bl-step-3" x="32" y="18" width="9" height="23" rx="2.4" fill="currentColor" />
                <path class="bl-cap" d="M23.5 5 8 11.5l15.5 6.5L39 11.5 23.5 5Z" fill="currentColor" />
                <path class="bl-cap" d="M13 15v5.6c0 2.7 4.7 4.9 10.5 4.9S34 23.3 34 20.6V15l-10.5 4.4L13 15Z" fill="currentColor" opacity=".55" />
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
        .bl-text { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
        .bl-text strong { font-size: 14.5px; letter-spacing: .01em; color: var(--cpp-ink); }
        .bl-text span { font-size: 12.5px; color: var(--cpp-ink-3); }
        .bl-bar { width: 132px; height: 3px; border-radius: 999px; background: color-mix(in srgb, var(--cpp-accent) 16%, transparent); overflow: hidden; }
        .bl-bar i { display: block; width: 42%; height: 100%; border-radius: 999px; background: var(--cpp-accent); animation: blSlide 1.15s ease-in-out infinite; }

        .bl-step, .bl-cap { transform-box: fill-box; transform-origin: center bottom; }
        .bl-step-1 { opacity: .45; animation: blFill 1.5s ease-in-out infinite; }
        .bl-step-2 { opacity: .72; animation: blFill 1.5s ease-in-out .18s infinite; }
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
}
