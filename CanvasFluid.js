class FluidRenderer extends Graphics2D {

}

const renderer = new FluidRenderer();

const canvas = renderer.canvas;

document.onload = function() {
	document.body.appendChild(canvas);
}