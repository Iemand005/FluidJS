class FluidRenderer extends Graphics2D {
	constructor() {
		super();
		/** @type {import("./Fluid.js").Fluid} */
		this.fluid = new Fluid;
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
	process.stdout.write('\x1b[H')
	// console.clear()
	draw()
}

setInterval(() => {
	renderer.fluid.step()
	render()
}, 100)