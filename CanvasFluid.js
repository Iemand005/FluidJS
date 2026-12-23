class FluidRenderer extends Graphics2D {

}

const renderer = new FluidRenderer();

/** @type {{ x: number; y: number; } | null} */
let last = null;

/** @param {MouseEvent} ev */
function onMouseMove(ev) {
	console.log(ev);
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