// Load after Fluid.js and Graphics2D. Fluid.js stays unchanged.
const GRID = 96, PASSES = 24, SWIRL = 0.15, FADE = 0.99;
const DYE = 2;   // colour cells per velocity cell: 1 = fastest, 3 = sharpest
const GLOW = 0.15;

class ColorFluid extends DyedFluid {
	/**
	 * @param {number} w
	 * @param {number} h
	 */
	constructor(w, h) {
		super(w, h);
		const make = () => new Float32Array(w * DYE * h * DYE);
		this.rgb = [make(), make(), make()];
		this.spare = [make(), make(), make()];
		this.curl = new Float32Array(w * h);
	}

	// replaces diffusion (it blurred the swirls): just stop flow through walls
	diffuseVelocity() {
		this.forEach((x, y, i) => {
			if (x === 0 || x === this.W - 1) this.u[i] = 0;
			if (y === 0 || y === this.H - 1) this.v[i] = 0;
		});
	}

	// fewer passes, starting from last step's answer
	solvePressure() {
		for (let i = 0; i < this.pressure.length; i++) this.pressure[i] *= 0.8;
		for (let n = 0; n < PASSES; n++) this.jacobiStep();
	}

	// swirl boost (vorticity confinement)
	swirl() {
		const { u, v, curl: c, W, H } = this;
		for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
			const i = y * W + x;
			c[i] = (v[i + 1] - v[i - 1] - u[i + W] + u[i - W]) / 2;
		}
		for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
			const i = y * W + x;
			const gx = (Math.abs(c[i + 1]) - Math.abs(c[i - 1])) / 2;
			const gy = (Math.abs(c[i + W]) - Math.abs(c[i - W])) / 2;
			const k = SWIRL * c[i] / (Math.hypot(gx, gy) + 1e-5);
			u[i] += gy * k;
			v[i] -= gx * k;
		}
	}

	step() {
		this.swirl();
		this.advect();
		this.diffuseVelocity();
		this.calculateDivergence();
		this.solvePressure();
		this.projectVelocity();
		this.moveDye();
	}

	advect() {
		const { u, v, nextU, nextV } = this;
		this.forEach((x, y, i) => {
			const mx = x - u[i] * 0.5, my = y - v[i] * 0.5;
			const fx = x - this.sample(u, mx, my);
			const fy = y - this.sample(v, mx, my);
			nextU[i] = this.sample(u, fx, fy) * 0.999;
			nextV[i] = this.sample(v, fx, fy) * 0.999;
		});
		this.u = nextU; this.nextU = u;
		this.v = nextV; this.nextV = v;
	}

	// carry the colours on the fine grid; the blend is written out for speed
	moveDye() {
		const { u, v, W, H, rgb, spare } = this;
		const w = W * DYE, h = H * DYE;
		const [r, g, b] = rgb, [nr, ng, nb] = spare;
		const maxX = w - 1.001, maxY = h - 1.001;

		for (let y = 0, i = 0; y < h; y++) {
			const vy = Math.max(0, Math.min(H - 1.001, (y + 0.5) / DYE - 0.5));
			const j = vy | 0, tv = vy - j, row = j * W;

			for (let x = 0; x < w; x++, i++) {
				const vx = Math.max(0, Math.min(W - 1.001, (x + 0.5) / DYE - 0.5));
				const k = vx | 0, sv = vx - k, q = row + k;
				const wa = (1 - sv) * (1 - tv), wb = sv * (1 - tv);
				const wc = (1 - sv) * tv, wd = sv * tv;

				let fx = x - (u[q] * wa + u[q + 1] * wb + u[q + W] * wc + u[q + W + 1] * wd) * DYE;
				let fy = y - (v[q] * wa + v[q + 1] * wb + v[q + W] * wc + v[q + W + 1] * wd) * DYE;
				fx = fx < 0 ? 0 : fx > maxX ? maxX : fx;
				fy = fy < 0 ? 0 : fy > maxY ? maxY : fy;

				const x0 = fx | 0, y0 = fy | 0, s = fx - x0, t = fy - y0;
				const p = y0 * w + x0;
				const a = (1 - s) * (1 - t) * FADE, c = s * (1 - t) * FADE;
				const d = (1 - s) * t * FADE, e = s * t * FADE;
				nr[i] = r[p] * a + r[p + 1] * c + r[p + w] * d + r[p + w + 1] * e;
				ng[i] = g[p] * a + g[p + 1] * c + g[p + w] * d + g[p + w + 1] * e;
				nb[i] = b[p] * a + b[p + 1] * c + b[p + w] * d + b[p + w + 1] * e;
			}
		}
		[this.rgb, this.spare] = [spare, rgb];
	}

	// soft round brush (x, y, radius in velocity cells)
	splat(x, y, dx, dy, color, radius = 6) {
		this.brush(x, y, radius, this.W, this.H, (i, k) => {
			this.u[i] += dx * k;
			this.v[i] += dy * k;
		});
		this.brush(x * DYE, y * DYE, radius * DYE, this.W * DYE, this.H * DYE, (i, k) => {
			for (let c = 0; c < 3; c++)
				this.rgb[c][i] = Math.min(2, this.rgb[c][i] + color[c] * k);
		});
	}

	brush(x, y, radius, w, h, paint) {
		const r = radius * 2;
		for (let cy = Math.max(0, Math.floor(y - r)); cy <= Math.min(h - 1, y + r); cy++)
			for (let cx = Math.max(0, Math.floor(x - r)); cx <= Math.min(w - 1, x + r); cx++)
				paint(cy * w + cx, Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / (radius * radius)));
	}
}

class FluidRenderer extends Graphics2D {

	/** @type {ColorFluid} */
	fluid;

	constructor() {
		super();
		this.small = document.createElement("canvas");
		this.smallCtx = this.small.getContext("2d");
		Object.assign(this.canvas.style, {
			position: "fixed", left: "0", top: "0", width: "100%", height: "100%",
			touchAction: "none", background: "#000"
		});
		/** @type {ColorFluid} */
		//@ts-ignore
		this.fluid = undefined;
		this.resize();
	}

	/**
	 * @param {number} [width]
	 * @param {number} [height]
	 */
	resize(width, height) {
		const sw = Math.max(1, window.innerWidth), sh = Math.max(1, window.innerHeight);
		this.canvas.width = sw;
		this.canvas.height = sh;
		const short = Math.min(sw, sh);
		const w = Math.round(GRID * Math.min(sw / short, 2.5));
		const h = Math.round(GRID * Math.min(sh / short, 2.5));
		if (this.fluid && this.fluid.W === w && this.fluid.H === h) return 1;
		/** @type {ColorFluid} */
		this.fluid = new ColorFluid(w, h);
		this.small.width = w * DYE;
		this.small.height = h * DYE;
		this.imageData = this.smallCtx.createImageData(w * DYE, h * DYE);
		return 1;
	}

	draw() {
		const { rgb } = this.fluid;
		const W = this.fluid.W * DYE, H = this.fluid.H * DYE;
		const [r, g, b] = rgb;
		const px = this.imageData.data;
		const lum = (i) => r[i] + g[i] + b[i];
		for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
			const i = y * W + x;
			// fake lighting from the slope of the dye
			const slope = (x > 0 ? lum(i - 1) : 0) - (x < W - 1 ? lum(i + 1) : 0)
				+ (y > 0 ? lum(i - W) : 0) - (y < H - 1 ? lum(i + W) : 0);
			const light = Math.max(0.6, Math.min(1.4, 1 + slope * 0.25));
			for (let c = 0; c < 3; c++)
				px[i * 4 + c] = 255 * (1 - Math.exp(-rgb[c][i] * light * 1.6));
			px[i * 4 + 3] = 255;
		}
		this.smallCtx.putImageData(this.imageData, 0, 0);

		const { ctx, canvas } = this;
		ctx.globalCompositeOperation = "source-over";
		ctx.filter = "none";
		ctx.drawImage(this.small, 0, 0, canvas.width, canvas.height);
		ctx.globalCompositeOperation = "lighter";   // glow
		ctx.filter = "blur(8px)";
		ctx.globalAlpha = GLOW;
		ctx.drawImage(this.small, 0, 0, canvas.width, canvas.height);
		ctx.globalAlpha = 1;
		ctx.filter = "none";
	}
}

const renderer = new FluidRenderer();
const canvas = renderer.canvas;
document.body.style.margin = "0";
document.body.appendChild(canvas);

let resizeTimer;
window.addEventListener("resize", () => {
	clearTimeout(resizeTimer);
	resizeTimer = setTimeout(() => renderer.resize(), 200);
});

const pointers = new Map();   // one entry per finger or mouse
let hue = 0;

const toGrid = (ev) => {
	const box = canvas.getBoundingClientRect();
	return [(ev.clientX - box.left) / box.width * renderer.fluid.W,
	(ev.clientY - box.top) / box.height * renderer.fluid.H];
};
const colour = (h) => [0, 2, 4].map((k) => (0.5 + 0.5 * Math.cos(h + k)) ** 2);

canvas.addEventListener("pointerdown", (ev) => {
	canvas.setPointerCapture(ev.pointerId);
	hue += 1.7;
	const [x, y] = toGrid(ev);
	pointers.set(ev.pointerId, { x, y, hue });
	renderer.fluid.splat(x, y, 0, 0, colour(hue));
});

canvas.addEventListener("pointermove", (ev) => {
	const p = pointers.get(ev.pointerId);
	if (!p) return;
	const [x, y] = toGrid(ev);
	const dx = x - p.x, dy = y - p.y;
	const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));   // no gaps in fast strokes
	const color = colour(p.hue += 0.03).map((c) => c * 0.25);
	for (let s = 1; s <= steps; s++)
		renderer.fluid.splat(p.x + dx * s / steps, p.y + dy * s / steps,
			dx * 0.5 / steps, dy * 0.5 / steps, color);
	p.x = x;
	p.y = y;
});

for (const type of ["pointerup", "pointercancel"])
	canvas.addEventListener(type, (ev) => pointers.delete(ev.pointerId));

const dt = 1 / 30;
let accumulator = 0;
let lastTime = performance.now();
let changed = false;

function render(now) {
	accumulator = Math.min(accumulator + (now - lastTime) / 1000, dt * 3);
	lastTime = now;
	while (accumulator >= dt) {
		renderer.fluid.step();
		accumulator -= dt;
		changed = true;
	}
	if (changed) renderer.draw();
	requestAnimationFrame(render);
}
requestAnimationFrame(render);