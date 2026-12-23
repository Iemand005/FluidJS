class FluidRenderer extends Graphics2D {

}

const renderer = new FluidRenderer();
	const canvas = renderer.canvas;

document.body.appendChild(canvas);
document.onload = function() {
	const canvas = renderer.canvas;
	document.body.appendChild(canvas);
}