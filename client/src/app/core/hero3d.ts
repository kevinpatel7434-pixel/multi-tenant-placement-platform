/**
 * Landing hero scene. Three.js lives in this module only, so the landing
 * component can pull it in with a dynamic import and the page paints its text
 * before any 3D code loads.
 *
 * The scene is deliberately small: one LineSegments for the card outlines and
 * their content lines, one LineSegments for a single hairline, one InstancedMesh
 * for the card fills. Three draw calls, no textures, no
 * post-processing. Nothing animates on its own: the camera only moves while
 * scroll progress is easing toward its target, and the loop stops as soon as it
 * settles.
 */
import * as THREE from 'three';

const LIGHT = { line: 0x10306b, fill: 0x10306b, grid: 0x10306b };
const DARK = { line: 0x8fb0ff, fill: 0x8fb0ff, grid: 0x8fb0ff };

type Card = { x: number; y: number; z: number; w: number; h: number; tilt: number; lift: number };

/** A short row of candidate cards, low in the frame. */
const CARDS: Card[] = [
    { x: -3.36, y: 0.16, z: -0.3, w: 1.34, h: 0.84, tilt: -0.03, lift: -0.16 },
    { x: -1.68, y: -0.16, z: -0.1, w: 1.38, h: 0.9, tilt: -0.015, lift: -0.2 },
    { x: 0, y: 0.08, z: 0.1, w: 1.46, h: 0.96, tilt: 0, lift: -0.26 },
    { x: 1.7, y: -0.18, z: -0.1, w: 1.38, h: 0.9, tilt: 0.015, lift: -0.2 },
    { x: 3.38, y: 0.14, z: -0.32, w: 1.34, h: 0.84, tilt: 0.03, lift: -0.16 },
];


/** What each card holds: a candidate, the role they are being placed into, and
 *  the stage they are at. Drawn into one texture atlas so the whole set is a
 *  single extra draw call. */
export type CardFace = { name: string; role: string; stage: string; initials: string };

export const FACES: CardFace[] = [
    { name: 'Ishita Patel', role: 'Backend Engineer', stage: 'Technical', initials: 'IP' },
    { name: 'Rohan Desai', role: 'Data Analyst', stage: 'Shortlisted', initials: 'RD' },
    { name: 'Diya Shah', role: 'QA Engineer', stage: 'Offer extended', initials: 'DS' },
    { name: 'Aarav Mehta', role: 'Frontend Developer', stage: 'Aptitude test', initials: 'AM' },
    { name: 'Meera Trivedi', role: 'Business Analyst', stage: 'Applied', initials: 'MT' },
];

const CELL_W = 256;
const CELL_H = 160;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

/** Draws the five card faces into one wide canvas. */
function drawFaces(canvas: HTMLCanvasElement, dark: boolean): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = CELL_W * FACES.length * 2;
    canvas.height = CELL_H * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const ink = dark ? '#e9eef8' : '#101828';
    const muted = dark ? '#aab5c9' : '#475467';
    const accent = dark ? '#5b86f0' : '#10306b';
    const soft = dark ? '#172542' : '#e9eefb';
    const line = dark ? '#2f3f5e' : '#d0d5dd';
    FACES.forEach((face, i) => {
        const ox = i * CELL_W;
        // avatar
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(ox + 26, 30, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(face.initials, ox + 26, 31);
        // name and role
        ctx.textAlign = 'left';
        ctx.fillStyle = ink;
        ctx.font = '600 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
        ctx.fillText(face.name, ox + 52, 26);
        ctx.fillStyle = muted;
        ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
        ctx.fillText(face.role, ox + 52, 42);
        // stage chip
        const label = face.stage;
        ctx.font = '600 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
        const w = ctx.measureText(label).width + 22;
        ctx.fillStyle = soft;
        roundRect(ctx, ox + 22, 92, w, 26, 6);
        ctx.fill();
        ctx.strokeStyle = line;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.fillText(label, ox + 33, 105);
        // two quiet content rules, like a list of details
        ctx.strokeStyle = line;
        ctx.beginPath();
        ctx.moveTo(ox + 22, 62);
        ctx.lineTo(ox + 132, 62);
        ctx.moveTo(ox + 22, 72);
        ctx.lineTo(ox + 98, 72);
        ctx.stroke();
    });
}

export interface HeroHandle {
    setProgress(p: number): void;
    setTheme(dark: boolean): void;
    resize(): void;
    pause(): void;
    resume(): void;
    dispose(): void;
}

/** Six segments per card: the four border edges and two content lines, so the
 *  whole card set is a single draw call. */
const SEGMENTS = 6;

function segmentPoints(card: Card, p: number): number[] {
    const hw = card.w / 2;
    const hh = card.h / 2;
    const cx = card.x;
    const cy = card.y + p * card.lift;
    const z = card.z;
    const left = cx - hw + 0.12;
    const out: number[] = [
        // border
        -hw + cx, -hh + cy, z, hw + cx, -hh + cy, z,
        hw + cx, -hh + cy, z, hw + cx, hh + cy, z,
        hw + cx, hh + cy, z, -hw + cx, hh + cy, z,
        -hw + cx, hh + cy, z, -hw + cx, -hh + cy, z,
        // two text lines
        left, cy + hh * 0.34, z, left + hw * 0.95, cy + hh * 0.34, z,
        left, cy + hh * 0.06, z, left + hw * 0.6, cy + hh * 0.06, z,
    ];
    return out;
}

function cardGeometry(): THREE.BufferGeometry {
    const points: number[] = [];
    for (const card of CARDS) points.push(...segmentPoints(card, 0));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    return geo;
}

export function mountHero(canvas: HTMLCanvasElement, dark: boolean): HeroHandle {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
    camera.position.set(0, 0.15, 8.6);

    const palette = dark ? DARK : LIGHT;

    // One hairline under the shelf instead of a grid: structure without noise
    // behind the copy.
    const horizonMat = new THREE.LineBasicMaterial({ color: palette.line, transparent: true, opacity: dark ? 0.3 : 0.22 });
    const horizonGeo = new THREE.BufferGeometry();
    horizonGeo.setAttribute('position', new THREE.Float32BufferAttribute([-9, 0, 0, 9, 0, 0], 3));
    const horizon = new THREE.LineSegments(horizonGeo, horizonMat);
    horizon.position.set(0, -2.58, -1.4);
    scene.add(horizon);

    // The composition sits low in the frame so the headline keeps clean white
    // behind it; the cards read as a shelf of candidate records under the copy.
    const group = new THREE.Group();
    group.position.set(0, -1.85, 0);
    scene.add(group);

    const fillMat = new THREE.MeshBasicMaterial({ color: palette.fill, transparent: true, opacity: dark ? 0.09 : 0.05 });
    const fills = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), fillMat, CARDS.length);
    fills.frustumCulled = false;
    const outlineMat = new THREE.LineBasicMaterial({ color: palette.line, transparent: true, opacity: dark ? 0.6 : 0.45 });
    const outlines = new THREE.LineSegments(cardGeometry(), outlineMat);
    outlines.frustumCulled = false;
    // One atlas, one instanced plane per card, one draw call for all the faces.
    const faceCanvas = document.createElement('canvas');
    drawFaces(faceCanvas, dark);
    const faceTexture = new THREE.CanvasTexture(faceCanvas);
    faceTexture.colorSpace = THREE.SRGBColorSpace;
    const cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(CARDS.map((_, i) => i)), 1);
    const faceMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: faceTexture }, cells: { value: CARDS.length } },
        vertexShader: `
            attribute float cell;
            varying vec2 vUv;
            varying float vCell;
            void main() {
                vUv = uv;
                vCell = cell;
                gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            uniform sampler2D map;
            uniform float cells;
            varying vec2 vUv;
            varying float vCell;
            void main() {
                vec2 uv = vec2((vCell + vUv.x) / cells, vUv.y);
                vec4 colour = texture2D(map, uv);
                if (colour.a < 0.02) discard;
                gl_FragColor = colour;
            }`,
    });
    const faces = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), faceMat, CARDS.length);
    faces.geometry.setAttribute('cell', cellAttr);
    faces.frustumCulled = false;
    group.add(fills, outlines, faces);

    const dummy = new THREE.Object3D();
    const positionAttr = outlines.geometry.getAttribute('position') as THREE.BufferAttribute;

    const apply = (p: number) => {
        CARDS.forEach((card, i) => {
            dummy.position.set(card.x, card.y + p * card.lift, card.z);
            dummy.rotation.set(0, 0, card.tilt + p * 0.02);
            dummy.scale.set(card.w, card.h, 1);
            dummy.updateMatrix();
            fills.setMatrixAt(i, dummy.matrix);
            dummy.position.z = card.z + 0.01;
            dummy.updateMatrix();
            faces.setMatrixAt(i, dummy.matrix);
            const points = segmentPoints(card, p);
            for (let v = 0; v < SEGMENTS * 2; v++) {
                positionAttr.setXYZ(i * SEGMENTS * 2 + v, points[v * 3], points[v * 3 + 1], points[v * 3 + 2]);
            }
        });
        fills.instanceMatrix.needsUpdate = true;
        faces.instanceMatrix.needsUpdate = true;
        positionAttr.needsUpdate = true;

        camera.position.z = 8.6 - p * 1.2;
        camera.position.y = 0.15 + p * 0.28;
        camera.rotation.x = -0.045 * p;
        group.rotation.y = -0.05 + p * 0.04;
    };

    const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // Phones get a wider field of view so the shelf still fits the frame.
        const narrow = w < 620;
        camera.fov = narrow ? 56 : 40;
        camera.updateProjectionMatrix();
        group.scale.setScalar(narrow ? 0.6 : 1);
        group.position.y = narrow ? -2.05 : -1.85;
        renderer.render(scene, camera);
    };

    let target = 0;
    let current = 0;
    let frame = 0;
    let running = true;

    const tick = () => {
        frame = 0;
        if (!running) return;
        const delta = target - current;
        if (Math.abs(delta) < 0.0015) {
            current = target;
            apply(current);
            renderer.render(scene, camera);
            return;
        }
        current += delta * 0.18;
        apply(current);
        renderer.render(scene, camera);
        frame = requestAnimationFrame(tick);
    };

    const draw = () => {
        if (!frame && running) frame = requestAnimationFrame(tick);
    };

    apply(0);
    resize();

    return {
        setProgress(p: number) {
            target = Math.min(1, Math.max(0, p));
            draw();
        },
        setTheme(nextDark: boolean) {
            const next = nextDark ? DARK : LIGHT;
            horizonMat.color.setHex(next.line);
            drawFaces(faceCanvas, nextDark);
            faceTexture.needsUpdate = true;
            fillMat.color.setHex(next.fill);
            outlineMat.color.setHex(next.line);
            fillMat.opacity = nextDark ? 0.09 : 0.05;
            outlineMat.opacity = nextDark ? 0.6 : 0.45;
            horizonMat.opacity = nextDark ? 0.3 : 0.22;
            renderer.render(scene, camera);
        },
        resize,
        pause() {
            running = false;
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
        },
        resume() {
            running = true;
            draw();
        },
        dispose() {
            running = false;
            if (frame) cancelAnimationFrame(frame);
            horizon.geometry.dispose();
            outlines.geometry.dispose();
            fills.geometry.dispose();
            horizonMat.dispose();
            fillMat.dispose();
            outlineMat.dispose();
            fills.dispose();
            faces.dispose();
            faceTexture.dispose();
            faceMat.dispose();
            renderer.dispose();
        },
    };
}
