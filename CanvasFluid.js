class FluidRenderer extends Graphics2D {
	constructor() {
		super();
		/** @type {import("./Fluid.js").Fluid} */
		this.fluid = new Fluid(100,100);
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

const renderer = new FluidRenderer();

/** @type {{ x: number; y: number; } | null} */
let last = {x:0, y:0};

/** @param {MouseEvent} ev */
function onMouseMove(ev) {
	console.log(ev);

	const x = ev.clientX
	const y = ev.clientY
	if (renderer.fluid.isInBounds(x, y) && last) {
		const i = y * renderer.fluid.W + x
	
		renderer.fluid.u[i] = x - last.x
		renderer.fluid.v[i] = y - last.y
	
	}
	last = { x: ev.clientX, y: ev.clientY };
}

/** @type {HTMLCanvasElement} */
const canvas = renderer.canvas;
document.body.appendChild(canvas);

canvas.addEventListener("mousedown", function() {

	window.addEventListener("mousemove", onMouseMove);
});

window.addEventListener("mouseup", function() {
	window.removeEventListener("mousemove", onMouseMove);
});

function render() {
	// process.stdout.write('\x1b[H')
	// console.clear()
	renderer.draw()
}

setInterval(() => {
	renderer.fluid.step()
	render()
}, 100)