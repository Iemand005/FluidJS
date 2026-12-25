
const GRID = 96, PASSES = 24, SWIRL = 0.15, FADE = 0.99;
const IE = (typeof document !== "undefined" && !!document.documentMode);
const DYE = IE ? 1 : 2;   // colour cells per velocity cell: 1 = fastest, 3 = sharpest
const GLOW = 0.15;
// Glow is disabled by default (expensive full-canvas compositing pass).
// Set window.__fluidGlow = true before load to enable it.

class ColorFluid extends DyedFluid {}

class FluidRenderer extends Graphics2D {
	constructor() {
		super();
		this.canvas.className = "fluid-canvas";
		/** @type {DyedFluid} */
		this.fluid = new ColorFluid(1, 1, 3, DYE);
		// reused luminance buffer
		this.lumBuffer = new Float32Array(1);
		// exp lookup table covering full input range
		const LUT_SIZE = 1024, LUT_MAX = 8;
		this.expLUT = new Float32Array(LUT_SIZE + 1);
		for (let i = 0; i <= LUT_SIZE; i++) this.expLUT[i] = Math.exp(-(i * LUT_MAX / LUT_SIZE));
		this.expLUTScale = LUT_SIZE / LUT_MAX;
		this.expLUTMax = LUT_MAX;
		this.resize();
	}

	/**
	 * @param {number} [width]
	 * @param {number} [height]
	 */
	resize(width, height) {
		const sw = Math.max(1, window.innerWidth), sh = Math.max(1, window.innerHeight);
		const short = Math.min(sw, sh);
		const w = Math.round(GRID * Math.min(sw / short, 2.5));
		const h = Math.round(GRID * Math.min(sh / short, 2.5));
		if (this.fluid && this.fluid.W === w && this.fluid.H === h) return 1;
		this.fluid = new ColorFluid(w, h, 3, DYE);
		const dw = w * DYE, dh = h * DYE;
		// bitmap at native simulation resolution; CSS scales to the window
		this.canvas.width = dw;
		this.canvas.height = dh;
		this.imageData = this.ctx.createImageData(dw, dh);
		this.lumBuffer = new Float32Array(dw * dh);
		return 1;
	}

	draw() {
		const { dye } = this.fluid;
		const W = this.fluid.W * DYE, H = this.fluid.H * DYE;
		const [r, g, b] = dye;
		const px = this.imageData.data;
		const lumArr = this.lumBuffer;
		for (let i = 0; i < W * H; i++) lumArr[i] = r[i] + g[i] + b[i];
		const lut = this.expLUT, lutScale = this.expLUTScale, lutMax = this.expLUTMax;
		for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
			const i = y * W + x;
			// fake lighting from the slope of the dye
			const slope = (x > 0 ? lumArr[i - 1] : 0) - (x < W - 1 ? lumArr[i + 1] : 0)
				+ (y > 0 ? lumArr[i - W] : 0) - (y < H - 1 ? lumArr[i + W] : 0);
			const light = Math.max(0.6, Math.min(1.4, 1 + slope * 0.25));
			for (let c = 0; c < 3; c++) {
				const xin = dye[c][i] * light * 1.6;
				let e;
				if (xin <= 0) e = 1;
				else if (xin >= lutMax) e = lut[lut.length - 1];
				else e = lut[(xin * lutScale) | 0];
				px[i * 4 + c] = 255 * (1 - e);
			}
			px[i * 4 + 3] = 255;
		}
		this.ctx.putImageData(this.imageData, 0, 0);
		if (typeof window !== "undefined" && window.__fluidGlow) {
			const ctx = this.ctx;
			ctx.globalCompositeOperation = "lighter";
			ctx.globalAlpha = GLOW;
			ctx.drawImage(this.canvas, 0, 0);
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = "source-over";
		}
	}
}

const renderer = new FluidRenderer();
const canvas = renderer.canvas;
document.body.appendChild(canvas);

let resizeTimer;
window.addEventListener("resize", () => {
	clearTimeout(resizeTimer);
	resizeTimer = setTimeout(() => renderer.resize(), 200);
});

const pointers = Object.create(null);
let hue = 0;

const toGrid = (ev) => {
	const box = canvas.getBoundingClientRect();
	return [(ev.clientX - box.left) / box.width * renderer.fluid.W,
	(ev.clientY - box.top) / box.height * renderer.fluid.H];
};
const colour = (h) => [0, 2, 4].map((k) => (0.5 + 0.5 * Math.cos(h + k)) ** 2);

/** @param {MouseEvent | PointerEvent} ev  */
function pointerId(ev) {
	return ev && ev.pointerId != null ? ev.pointerId : "mouse";
}

function onPointerDown(ev) {
	const id = pointerId(ev);
	if (typeof canvas.setPointerCapture === "function" && ev.pointerId != null) {
		try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* IE/HTA */ }
	}
	hue += 1.7;
	const [x, y] = toGrid(ev);
	pointers[id] = { x, y, hue };
	renderer.fluid.splat(x, y, 0, 0, colour(hue), renderer.fluid.splatRadius);
}

function onPointerMove(ev) {
	const id = pointerId(ev);
	const p = pointers[id];
	if (!p) return;
	const [x, y] = toGrid(ev);
	const dx = x - p.x, dy = y - p.y;
	if (Math.hypot(dx, dy) < 0.75) { p.x = x; p.y = y; return; }   // ignore tiny movement
	const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));   // no gaps in fast strokes
	const color = colour(p.hue += 0.03).map((c) => c * 0.25);
	for (let s = 1; s <= steps; s++)
		renderer.fluid.splat(p.x + dx * s / steps, p.y + dy * s / steps,
			dx * 0.5 / steps, dy * 0.5 / steps, color, renderer.fluid.splatRadius);
	p.x = x;
	p.y = y;
}

function onPointerUp(ev) {
	delete pointers[pointerId(ev)];
}

// Standard pointer events
canvas.addEventListener("pointerdown", onPointerDown);
canvas.addEventListener("pointermove", onPointerMove);
canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", onPointerUp);

// Expose for HTA/mouse-event shim builds.
window.fluidPointerDown = onPointerDown;
window.fluidPointerMove = onPointerMove;
window.fluidPointerUp = onPointerUp;

const dt = 1 / 60;
let accumulator = 0;
let lastTime = performance.now();
let changed = false;

function render(now) {
	accumulator = Math.min(accumulator + (now - lastTime) / 1000, dt * 3);
	lastTime = now;
	while (accumulator >= dt) {
		// keep emitting smoke for pointers that are held still
		for (const id in pointers) {
			const p = pointers[id];
			if (!p) continue;
			p.hue += 0.01;
			const color = colour(p.hue).map((c) => c * 0.25);
			renderer.fluid.splat(p.x, p.y, 0, 0, color, renderer.fluid.splatRadius);
		}
		renderer.fluid.step();
		accumulator -= dt;
		changed = true;
	}
	if (changed) renderer.draw();
	requestAnimationFrame(render);
}
requestAnimationFrame(render);