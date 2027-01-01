/** Landing-page capability checks. No Three.js here: the landing chunk must
 *  stay small, and the 3D module is loaded on its own after first paint. */

export function prefersReducedMotion(): boolean {
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

export function webglAvailable(): boolean {
    try {
        const canvas = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
    } catch {
        return false;
    }
}

/** A cheap device: not enough cores, little memory, or the user asked for less
 *  data. These get the static hero rather than a WebGL context. */
export function weakDevice(): boolean {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if ((nav.hardwareConcurrency || 8) <= 2) return true;
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 2) return true;
    if (nav.connection?.saveData) return true;
    return false;
}
