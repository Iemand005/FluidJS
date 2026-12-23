class FluidRenderer extends Graphics2D {
	/**
	 * @param {number} width
	 * @param {number} height
	 * @param {number} scale
	 */
	constructor(width, height, scale) {
		super();
		/** @type {import("./Fluid.js").Fluid} */
		this.fluid = new Fluid(width, height);

		this.canvas.style.width = width * scale + "px";
		this.canvas.style.height = height * scale + "px";
	}

	draw() {
		const { W, H, ink } = this.fluid;

		if (!this.imageData || this.imageData.width !== W || this.imageData.height !== H) {
			this.canvas.width = W;
			this.canvas.height = H;
			this.imageData = this.ctx.createImageData(renderer.fluid.W, renderer.fluid.H);
		}

		const pixels = this.imageData.data;

		for (let i = 0; i < ink.length; i++) {
			const value = Math.max(0, Math.min(1, ink[i])) * 255;
			const p = i * 4;

			pixels[p] = value;
			pixels[p + 1] = value;
			pixels[p + 2] = value;
			pixels[p + 3] = 255;
		}

		this.ctx.putImageData(this.imageData, 0, 0);
	}
}

const renderer = new FluidRenderer(100, 100, 8);

/**
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 */
function manhattan2D(x1, y1, x2, y2) {
  return Math.abs(x2 - x1) + Math.abs(y2 - y1);
}

/** @type {{ x: number; y: number; } | null} */
let last = {x:0, y:0};

const scale = 8;

/** @param {MouseEvent} ev */
function onMouseMove(ev) {

	const x = Math.floor(ev.offsetX / scale);
	const y = Math.floor(ev.offsetY / scale);
	if (renderer.fluid.isInBounds(x, y) && last) {
		const i = y * renderer.fluid.W + x
	
		renderer.fluid.ink[i] = 1
		for (let offX = x - 10; offX <= x + 10; offX++) for (let offY = y - 10; offY <= y + 10; offY++) if (renderer.fluid.isInBounds(offX, offY)) {
			const i = offY * renderer.fluid.W + offX
			renderer.fluid.ink[i] = 1 / Math.max(1, manhattan2D(x, y, offX, offY))
			renderer.fluid.u[i] += (x - last.x)* 1
			renderer.fluid.v[i] += (y - last.y)* 1
		}
	}
	last = { x, y };
}

/** @type {HTMLCanvasElement} */
const canvas = renderer.canvas;
document.body.appendChild(canvas);

canvas.addEventListener("pointerdown", function() {

	window.addEventListener("pointermove", onMouseMove);
});

window.addEventListener("pointerup", function() {
	window.removeEventListener("pointermove", onMouseMove);
});

renderer.fluid.u.fill(1);
renderer.fluid.v.fill(0);

const dt = 1 / 30;
let accumulator = 0;
let lastTime = performance.now();

/** @param {number} now */
function render(now) {
	accumulator += (now - lastTime) / 1000;
	accumulator = Math.min(accumulator, dt * 5);
	lastTime = now;

	while (accumulator >= dt) {
		renderer.fluid.step();
		accumulator -= dt;
	}

	renderer.draw();
	requestAnimationFrame(render);
}

requestAnimationFrame(render);