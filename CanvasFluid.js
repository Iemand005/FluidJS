class FluidRenderer extends Graphics2D {

}

const renderer = new FluidRenderer();

function onMouseMove(ev) {
	console.log(ev)
}

/** @type {HTMLCanvasElement} */
const canvas = renderer.canvas;
document.body.appendChild(canvas);

canvas.addEventListener("mousedown", function() {

	window.addEventListener("mousemove", onMouseMove);
});

canvas.addEventListener("mouseup", function() {
	window.removeEventListener("mousemove", onMouseMove);
});