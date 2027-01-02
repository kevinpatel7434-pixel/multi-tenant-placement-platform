import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService, Motivation, errorText } from './api.service';
import { IconComponent } from './icon.component';

/**
 * The reason to come back: what this person has already done here, and the one next
 * step that is actually reachable.
 *
 * Every figure comes from `/api/v1/motivation`, which reads the store. Nothing is
 * invented: a milestone the platform cannot measure is not on the card at all. Earned
 * milestones are filled, the rest are pale outlines, so the gap is visible without a
 * table of numbers.
 */
@Component({
    selector: 'app-motivation',
    imports: [IconComponent],
    template: `
        @if (data(); as m) {
            <section class="motive" aria-label="Your progress">
                <div class="motive-ring" [style.--pct]="m.progress.pct + '%'">
                    <svg viewBox="0 0 44 44" aria-hidden="true">
                        <circle class="track" cx="22" cy="22" r="18" />
                        <circle class="fill" cx="22" cy="22" r="18" [attr.stroke-dasharray]="circumference" [attr.stroke-dashoffset]="offset(m.progress.pct)" />
                    </svg>
                    <span class="pct">{{ m.progress.pct }}<small>%</small></span>
                </div>
                <div class="motive-body">
                    <div class="motive-eyebrow">Your progress</div>
                    <h2 class="motive-head">{{ m.headline }}</h2>
                    <p class="motive-line">{{ m.line }}</p>
                    @if (m.next) {
                        <div class="motive-next">
                            <app-icon name="arrowright"></app-icon>
                            <span><strong>Next:</strong> {{ m.next.label }}<span class="muted"> · {{ m.next.detail }}</span></span>
                        </div>
                    } @else {
                        <div class="motive-next done"><app-icon name="checkcircle"></app-icon><span>Every milestone on this card is earned. The next one is yours to set.</span></div>
                    }
                </div>
                <div class="motive-badges">
                    @for (ms of m.milestones; track ms.id) {
                        <span class="motive-badge" [class.earned]="ms.done" [title]="ms.detail">
                            <app-icon [name]="ms.done ? 'checkcircle' : 'star'"></app-icon>
                            <span>{{ ms.label }}</span>
                            @if (ms.detail) { <em>{{ ms.detail }}</em> }
                        </span>
                    }
                </div>
            </section>
        }
    `,
    styles: [`
        .motive {
            position: relative;
            display: grid;
            grid-template-columns: auto 1fr;
            gap: 18px 22px;
            padding: 18px 20px;
            margin-bottom: 16px;
            border-radius: 18px;
            border: 1px solid color-mix(in srgb, var(--cpp-line) 70%, var(--cpp-accent));
            background:
                radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--cpp-accent) 14%, transparent), transparent 60%),
                linear-gradient(160deg, color-mix(in srgb, var(--cpp-surface) 92%, #ffffff), var(--cpp-surface));
            box-shadow: 0 18px 40px -28px rgba(16, 24, 40, .55);
            overflow: hidden;
        }
        .motive::after {
            content: '';
            position: absolute;
            inset: 0 0 auto 0;
            height: 1px;
            background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--cpp-accent) 55%, transparent), transparent);
        }
        .motive-ring { position: relative; width: 84px; height: 84px; display: grid; place-items: center; align-self: center; }
        .motive-ring svg { width: 84px; height: 84px; transform: rotate(-90deg); }
        .motive-ring circle { fill: none; stroke-width: 4.4; stroke-linecap: round; }
        .motive-ring .track { stroke: color-mix(in srgb, var(--cpp-line) 80%, transparent); }
        .motive-ring .fill { stroke: var(--cpp-accent); transition: stroke-dashoffset 600ms ease; }
        .motive-ring .pct { position: absolute; font-weight: 800; font-size: 19px; color: var(--cpp-ink); }
        .motive-ring .pct small { font-size: 11px; font-weight: 700; margin-left: 1px; color: var(--cpp-ink-3); }
        .motive-body { min-width: 0; display: flex; flex-direction: column; gap: 4px; justify-content: center; }
        .motive-eyebrow { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; font-weight: 800; color: var(--cpp-accent); }
        .motive-head { margin: 0; font-size: clamp(17.6px, calc(15.5px + 0.35vw), 21.25px); line-height: 1.25; }
        .motive-line { margin: 0; color: var(--cpp-ink-2); font-size: 13.75px; max-width: 70ch; }
        .motive-next { display: inline-flex; align-items: center; gap: 7px; margin-top: 4px; font-size: 13px; color: var(--cpp-ink-2); }
        .motive-next app-icon { color: var(--cpp-accent); }
        .motive-next.done { color: var(--cpp-ink-3); }
        .motive-next.done app-icon { color: #15803d; }
        .motive-badges { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
        .motive-badge {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 6px 10px; border-radius: 999px;
            border: 1px dashed color-mix(in srgb, var(--cpp-line) 85%, transparent);
            background: color-mix(in srgb, var(--cpp-surface-2) 70%, transparent);
            color: var(--cpp-ink-3); font-size: 12.5px; font-weight: 600;
        }
        .motive-badge em { font-style: normal; font-weight: 500; opacity: .75; }
        .motive-badge.earned {
            border: 1px solid color-mix(in srgb, var(--cpp-accent) 42%, transparent);
            background: color-mix(in srgb, var(--cpp-accent) 13%, var(--cpp-surface));
            color: color-mix(in srgb, var(--cpp-accent) 72%, var(--cpp-ink));
        }
        .motive-badge.earned app-icon { color: var(--cpp-accent); }
        :host-context([data-theme="dark"]) .motive {
            background:
                radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--cpp-accent) 22%, transparent), transparent 62%),
                linear-gradient(160deg, color-mix(in srgb, var(--cpp-surface) 88%, #0a1424), var(--cpp-surface));
            box-shadow: 0 18px 40px -26px rgba(0, 0, 0, .8);
        }
        :host-context([data-theme="dark"]) .motive-badge.earned { color: color-mix(in srgb, var(--cpp-accent) 55%, #ffffff); }
        @media (max-width: 700px) {
            .motive { grid-template-columns: auto 1fr; gap: 14px; padding: 16px; }
            .motive-ring, .motive-ring svg { width: 68px; height: 68px; }
            .motive-ring .pct { font-size: 16px; }
            .motive-badge { font-size: 12px; }
        }
    `],
})
export class MotivationComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly data = signal<Motivation | null>(null);
    readonly error = signal('');
    readonly circumference = 2 * Math.PI * 18;

    ngOnInit(): void {
        this.api.motivation().subscribe({
            next: (m) => this.data.set(m),
            error: (err) => this.error.set(errorText(err)),
        });
    }

    offset(pct: number): number {
        return this.circumference * (1 - Math.max(0, Math.min(100, pct)) / 100);
    }
}
