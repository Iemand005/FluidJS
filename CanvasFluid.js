class FluidRenderer extends Graphics2D {

}

const renderer = new FluidRenderer();

/** @type {HTMLCanvasElement} */
const canvas = renderer.canvas;
document.body.appendChild(canvas);

canvas.addEventListener("mousedown", function() {

	window.addEventListener("mousemove", function() {

	});
});