// Load after Fluid.js and Graphics2D. Fluid.js stays unchanged.
const GRID = 128, SCALE = 5, PASSES = 24, SWIRL = 0.15, FADE = 0.99;

class ColorFluid extends Fluid {
	constructor(w, h) {
		super(w, h);
		const make = () => new Float32Array(w * h);
		this.rgb = [make(), make(), make()];
		this.spare = [make(), make(), make()];
		this.curl = make();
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
		super.step();
		// carry the three colours along the new velocity
		const { u, v, rgb, spare } = this;
		this.forEach((x, y, i) => {
			const fx = x - this.sample(u, x - u[i] / 2, y - v[i] / 2);
			const fy = y - this.sample(v, x - u[i] / 2, y - v[i] / 2);
			for (let c = 0; c < 3; c++) spare[c][i] = this.sample(rgb[c], fx, fy) * FADE;
		});
		[this.rgb, this.spare] = [spare, rgb];
	}

	// soft round brush
	splat(x, y, dx, dy, color, radius = 4) {
		const r = radius * 2;
		for (let cy = Math.floor(y - r); cy <= y + r; cy++)
			for (let cx = Math.floor(x - r); cx <= x + r; cx++) {
				if (!this.isInBounds(cx, cy)) continue;
				const k = Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / (radius * radius));
				const i = cy * this.W + cx;
				this.u[i] += dx * k;
				this.v[i] += dy * k;
				for (let c = 0; c < 3; c++)
					this.rgb[c][i] = Math.min(2, this.rgb[c][i] + color[c] * k);
			}
	}
}

class FluidRenderer extends Graphics2D {
	constructor(width, height, scale) {
		super();
		this.fluid = new ColorFluid(width, height);
		this.small = document.createElement("canvas");
		this.small.width = width;
		this.small.height = height;
		this.smallCtx = this.small.getContext("2d");
		this.imageData = this.smallCtx.createImageData(width, height);
		this.canvas.width = width * scale;
		this.canvas.height = height * scale;
		Object.assign(this.canvas.style, {
			width: width * scale + "px", maxWidth: "100%",
			aspectRatio: `${width} / ${height}`, touchAction: "none", background: "#000"
		});
	}

	draw() {
		const { W, H, rgb } = this.fluid;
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
		ctx.filter = "blur(14px)";
		ctx.globalAlpha = 0.5;
		ctx.drawImage(this.small, 0, 0, canvas.width, canvas.height);
		ctx.globalAlpha = 1;
		ctx.filter = "none";
	}
}

const renderer = new FluidRenderer(GRID, GRID, SCALE);
const canvas = renderer.canvas;
document.body.appendChild(canvas);

const pointers = new Map();   // one entry per finger or mouse
let hue = 0;

const toGrid = (ev) => {
	const box = canvas.getBoundingClientRect();
	return [(ev.clientX - box.left) / box.width * GRID, (ev.clientY - box.top) / box.height * GRID];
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

function render(now) {
	accumulator = Math.min(accumulator + (now - lastTime) / 1000, dt * 3);
	lastTime = now;
	while (accumulator >= dt) {
		renderer.fluid.step();
		accumulator -= dt;
	}
	renderer.draw();
	requestAnimationFrame(render);
}
requestAnimationFrame(render);