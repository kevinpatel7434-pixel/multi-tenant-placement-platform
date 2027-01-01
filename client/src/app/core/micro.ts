/**
 * Micro-interactions: the small confirmations a click gets. Every one is a class
 * toggle or an overlay, so Angular's own nodes are never moved or rebuilt, and all
 * of them stay inside 150 to 320 ms with an ease-out curve. With
 * `prefers-reduced-motion: reduce` every function returns without doing anything.
 */
import { prefersReducedMotion } from './motion';

/** How long the done label stays up, before it fades back to the real label. */
export const MORPH_MS = 280;

/**
 * Turns a button's label into a short confirmation without moving the button.
 * The width is locked to its current size first, the real label fades out, and the
 * done label fades in on top of it; after `ms` the overlay is removed and the real
 * label comes back (by then it is usually the new state, e.g. "Applied").
 */
export function morphAction(btn: Element | null | undefined, doneLabel: string, ms: number = MORPH_MS): void {
    const el = btn as HTMLElement | null;
    if (!el || !doneLabel || prefersReducedMotion()) return;
    if (el.dataset['microMorph']) return;
    el.dataset['microMorph'] = '1';
    // Lock the width so a longer or shorter word cannot resize the button.
    const width = el.getBoundingClientRect().width;
    if (width) el.style.minWidth = `${Math.ceil(width)}px`;
    // The button's text colour is what makes the real label vanish; the overlay
    // carries that colour, so the done label reads exactly like the real one.
    const colour = window.getComputedStyle(el).color;
    const label = document.createElement('span');
    label.className = 'micro-morph-label';
    label.textContent = doneLabel;
    label.style.color = colour;
    el.appendChild(label);
    el.classList.add('micro-morph');
    window.setTimeout(() => {
        label.remove();
        el.classList.remove('micro-morph');
        delete el.dataset['microMorph'];
        window.setTimeout(() => { el.style.minWidth = ''; }, 160);
    }, Math.max(150, Math.min(320, ms)));
}

/** A count that just changed gives one small bump, so the eye finds it. */
export function pop(el: Element | null | undefined, ms = 220): void {
    const node = el as HTMLElement | null;
    if (!node || prefersReducedMotion()) return;
    node.classList.remove('micro-pop');
    // Reading the width restarts the animation when the count changes twice quickly.
    void node.offsetWidth;
    node.classList.add('micro-pop');
    window.setTimeout(() => node.classList.remove('micro-pop'), ms);
}

/** The theme toggle's icon turns over, so the swap reads as a change, not a flicker. */
export function flipIcon(el: Element | null | undefined, ms = 260): void {
    const node = el as HTMLElement | null;
    if (!node || prefersReducedMotion()) return;
    node.classList.remove('micro-flip');
    void node.offsetWidth;
    node.classList.add('micro-flip');
    window.setTimeout(() => node.classList.remove('micro-flip'), ms);
}
