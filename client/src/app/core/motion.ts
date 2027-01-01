/** Entry motion: count numbers up once and sweep donuts, never on a re-render. */
export function prefersReducedMotion(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function runEntryMotion(root: ParentNode = document, ms = 320): void {
    if (prefersReducedMotion()) return;
    const numbers = root.querySelectorAll<HTMLElement>('.num, .stat-value, .kpi-num, .money-num, .donut-num');
    numbers.forEach((el) => {
        if (el.dataset['motionDone']) return;
        const raw = (el.textContent || '').trim();
        const match = raw.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
        if (!match) { el.dataset['motionDone'] = '1'; return; }
        const target = Number(match[2].replace(/,/g, ''));
        el.dataset['motionDone'] = '1';
        if (!Number.isFinite(target) || Math.abs(target) > 1e7) return;
        const decimals = (match[2].split('.')[1] || '').length;
        const started = performance.now();
        const paint = (value: number) => {
            el.textContent = `${match[1]}${decimals ? value.toFixed(decimals) : Math.round(value).toLocaleString('en-IN')}${match[3]}`;
        };
        const step = (now: number) => {
            const t = Math.min(1, (now - started) / ms);
            const eased = 1 - Math.pow(1 - t, 3);
            paint(target * eased);
            if (t < 1) requestAnimationFrame(step);
            else el.textContent = raw;
        };
        paint(0);
        requestAnimationFrame(step);
    });
    root.querySelectorAll<SVGCircleElement>('.donut .value').forEach((circle) => {
        if (circle.dataset['motionDone']) return;
        circle.dataset['motionDone'] = '1';
        // The arc is drawn with stroke-dasharray "dash gap": sweep it from nothing.
        const parts = (circle.getAttribute('stroke-dasharray') || '').trim().split(/[\s,]+/).filter(Boolean);
        const dash = parts[0];
        const gap = parts[1] || dash;
        if (!dash) return;
        const real = circle.getAttribute('stroke-dasharray');
        circle.setAttribute('stroke-dasharray', `0 ${gap}`);
        requestAnimationFrame(() => requestAnimationFrame(() => circle.setAttribute('stroke-dasharray', real || `${dash} ${gap}`)));
    });
}
