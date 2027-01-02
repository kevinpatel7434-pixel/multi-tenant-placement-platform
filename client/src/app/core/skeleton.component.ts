import { Component, input } from '@angular/core';

type Kind = 'rows' | 'table' | 'cards' | 'dashboard' | 'lines';

/**
 * The shape of what is coming, so the page does not jump when it lands. Every block is
 * the same size as the real one and shimmers until the data arrives; with reduced motion
 * the shimmer is off and the blocks simply sit there.
 *
 *   <app-skeleton kind="table" [rows]="6" [cols]="5" />
 *   <app-skeleton kind="cards" [count]="4" />
 */
@Component({
    selector: 'app-skeleton',
    template: `
        <div class="sk" [attr.aria-busy]="true" aria-live="polite">
            <span class="sk-sr">Loading</span>
            @switch (kind()) {
                @case ('cards') {
                    <div class="sk-cards">
                        @for (i of items(count()); track i) {
                            <div class="sk-card">
                                <span class="sk-bar" style="width: 46%; height: 10px"></span>
                                <span class="sk-bar" style="width: 62%; height: 26px"></span>
                                <span class="sk-bar" style="width: 72%; height: 9px"></span>
                            </div>
                        }
                    </div>
                }
                @case ('dashboard') {
                    <div class="sk-hero">
                        <span class="sk-bar" style="width: 190px; height: 22px"></span>
                        <span class="sk-bar" style="width: 260px; height: 11px"></span>
                    </div>
                    <div class="sk-cards">
                        @for (i of items(4); track i) {
                            <div class="sk-card">
                                <span class="sk-bar" style="width: 52%; height: 10px"></span>
                                <span class="sk-bar" style="width: 40%; height: 26px"></span>
                                <span class="sk-bar" style="width: 68%; height: 9px"></span>
                            </div>
                        }
                    </div>
                    <div class="sk-panel">
                        <span class="sk-bar" style="width: 34%; height: 12px"></span>
                        @for (i of items(3); track i) {
                            <div class="sk-row">
                                <span class="sk-dot"></span>
                                <span class="sk-lines">
                                    <span class="sk-bar" style="width: 46%; height: 11px"></span>
                                    <span class="sk-bar" style="width: 30%; height: 9px"></span>
                                </span>
                                <span class="sk-bar" style="width: 64px; height: 22px; border-radius: 999px"></span>
                            </div>
                        }
                    </div>
                }
                @case ('table') {
                    <div class="sk-panel">
                        <div class="sk-row sk-row--head">
                            @for (c of items(cols()); track c) {
                                <span class="sk-bar" style="width: 62%; height: 10px"></span>
                            }
                        </div>
                        @for (r of items(rows()); track r) {
                            <div class="sk-row">
                                @for (c of items(cols()); track c) {
                                    <span class="sk-bar" [style.width]="c === 1 ? '76%' : '52%'" style="height: 10px"></span>
                                }
                            </div>
                        }
                    </div>
                }
                @case ('lines') {
                    <div class="sk-lines">
                        @for (i of items(rows()); track i) {
                            <span class="sk-bar" [style.width]="i % 3 === 0 ? '58%' : '100%'" style="height: 11px"></span>
                        }
                    </div>
                }
                @default {
                    <div class="sk-panel">
                        @for (i of items(rows()); track i) {
                            <div class="sk-row">
                                <span class="sk-dot"></span>
                                <span class="sk-lines">
                                    <span class="sk-bar" style="width: 52%; height: 11px"></span>
                                    <span class="sk-bar" style="width: 34%; height: 9px"></span>
                                </span>
                                <span class="sk-bar" style="width: 62px; height: 10px"></span>
                            </div>
                        }
                    </div>
                }
            }
        </div>
    `,
    styles: [`
        .sk { display: flex; flex-direction: column; gap: 12px; }
        .sk-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        .sk-hero { display: flex; flex-direction: column; gap: 9px; margin-bottom: 4px; }
        .sk-cards { display: grid; gap: 14px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
        .sk-card { display: flex; flex-direction: column; gap: 9px; padding: 16px; border: 1px solid var(--cpp-line); border-radius: var(--cpp-radius); background: var(--cpp-surface); }
        .sk-panel { border: 1px solid var(--cpp-line); border-radius: var(--cpp-radius); background: var(--cpp-surface); padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
        .sk-row { display: flex; align-items: center; gap: 14px; }
        .sk-row--head { opacity: .8; }
        .sk-lines { display: flex; flex-direction: column; gap: 7px; flex: 1 1 auto; }
        .sk-dot { width: 30px; height: 30px; border-radius: 50%; flex: 0 0 auto; background: var(--sk-base); }
        .sk-bar {
            display: block; border-radius: 5px; background: var(--sk-base);
            background-image: linear-gradient(90deg, transparent, var(--sk-shine), transparent);
            background-size: 220% 100%; background-repeat: no-repeat;
            animation: skShimmer 1.35s ease-in-out infinite;
        }
        .sk { --sk-base: color-mix(in srgb, var(--cpp-ink) 9%, var(--cpp-surface)); --sk-shine: color-mix(in srgb, var(--cpp-ink) 4%, transparent); }
        @keyframes skShimmer { 0% { background-position: 140% 0; } 100% { background-position: -60% 0; } }
        @media (max-width: 900px) { .sk-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 560px) { .sk-cards { grid-template-columns: minmax(0, 1fr); } }
        @media (prefers-reduced-motion: reduce) {
            .sk-bar { animation: none; background-image: none; }
        }
    `],
})
export class SkeletonComponent {
    readonly kind = input<Kind>('rows');
    readonly rows = input(5);
    readonly cols = input(5);
    readonly count = input(4);
    items(n: number): number[] { return Array.from({ length: Math.max(1, n) }, (_, i) => i + 1); }
}
