import { Component, computed, input, signal } from '@angular/core';

export interface BarPoint { label: string; value: number; }

/**
 * A bar chart with real axis labels and a hover tooltip, drawn as inline SVG so
 * it needs no chart library and keeps the same type scale as the page.
 */
@Component({
    selector: 'app-bar-chart',
    template: `
        <div class="chart-wrap">
            <svg class="chart" [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="xMidYMid meet" role="img" [attr.aria-label]="aria()">
                @for (t of ticks(); track t.value) {
                    <line class="grid-line" [attr.x1]="pad.left" [attr.x2]="W - pad.right" [attr.y1]="t.y" [attr.y2]="t.y" />
                    <text class="tick" [attr.x]="pad.left - 8" [attr.y]="t.y + 3.5" text-anchor="end">{{ t.value }}</text>
                }
                <line class="axis" [attr.x1]="pad.left" [attr.x2]="W - pad.right" [attr.y1]="H - pad.bottom" [attr.y2]="H - pad.bottom" />
                @for (b of bars(); track b.label) {
                    <rect class="bar" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx="2"
                          (mouseenter)="hover.set(b)" (mouseleave)="hover.set(null)" />
                    <rect class="bar-hit" [attr.x]="b.x" [attr.y]="pad.top" [attr.width]="b.w" [attr.height]="H - pad.top - pad.bottom"
                          (mouseenter)="hover.set(b)" (mouseleave)="hover.set(null)" />
                    <text class="tick" [attr.x]="b.x + b.w / 2" [attr.y]="H - pad.bottom + 14" text-anchor="middle">{{ b.label }}</text>
                }
            </svg>
            @if (hover(); as h) {
                <div class="chart-tip" [style.left.%]="(h.x + h.w / 2) / W * 100" [style.top.%]="h.y / H * 100">
                    {{ h.label }}: {{ h.value }}{{ unit() }}
                </div>
            }
        </div>
    `,
})
export class BarChartComponent {
    readonly data = input.required<BarPoint[]>();
    readonly unit = input('');
    readonly W = 640;
    readonly H = 240;
    readonly pad = { top: 12, right: 8, bottom: 30, left: 38 };
    readonly hover = signal<{ label: string; value: number; x: number; y: number; w: number; h: number } | null>(null);

    readonly max = computed(() => Math.max(1, ...this.data().map((d) => d.value)));
    /** A whole-number step so the axis never repeats a label. */
    readonly step = computed(() => {
        const m = this.max();
        const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
        for (const s of steps) if (m / s <= 5) return s;
        return Math.ceil(m / 5);
    });
    readonly scaleMax = computed(() => Math.max(this.step(), Math.ceil(this.max() / this.step()) * this.step()));
    readonly ticks = computed(() => {
        const step = this.step();
        const top = this.scaleMax();
        const out: { value: number; y: number }[] = [];
        for (let v = 0; v <= top; v += step) {
            out.push({ value: v, y: this.H - this.pad.bottom - (this.H - this.pad.top - this.pad.bottom) * (v / top) });
        }
        return out;
    });
    readonly bars = computed(() => {
        const rows = this.data();
        const innerW = this.W - this.pad.left - this.pad.right;
        const innerH = this.H - this.pad.top - this.pad.bottom;
        const slot = innerW / Math.max(1, rows.length);
        const w = Math.min(46, slot * 0.62);
        return rows.map((r, i) => {
            const h = (r.value / this.scaleMax()) * innerH;
            return { label: r.label, value: r.value, x: this.pad.left + slot * i + (slot - w) / 2, y: this.H - this.pad.bottom - h, w, h };
        });
    });
    readonly aria = computed(() => this.data().map((d) => `${d.label}: ${d.value}${this.unit()}`).join(', '));
}

/**
 * Placement status donut with the percentage in the middle.
 */
@Component({
    selector: 'app-donut',
    template: `
        <svg class="donut" viewBox="0 0 150 150" width="150" height="150" role="img" [attr.aria-label]="label() + ': ' + pct() + '%'">
            <circle class="track" cx="75" cy="75" r="58" fill="none" stroke-width="14" />
            <circle class="value" cx="75" cy="75" r="58" fill="none" stroke-width="14" stroke-linecap="butt"
                    [attr.stroke-dasharray]="dash()" transform="rotate(-90 75 75)" />
            <text class="donut-num" x="75" y="76" text-anchor="middle">{{ pct() }}%</text>
            <text class="donut-cap" x="75" y="94" text-anchor="middle">{{ caption() }}</text>
        </svg>
    `,
})
export class DonutComponent {
    readonly value = input.required<number>();
    readonly label = input('Placed');
    readonly caption = input('Placed');
    readonly pct = computed(() => Math.max(0, Math.min(100, Math.round(this.value()))));
    readonly dash = computed(() => {
        const c = 2 * Math.PI * 58;
        const filled = (this.pct() / 100) * c;
        return `${filled} ${c - filled}`;
    });
}
