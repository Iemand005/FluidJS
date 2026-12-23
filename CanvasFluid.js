class FluidRenderer extends Graphics2D {

}

const renderer = new FluidRenderer();


document.onload = function() {
	const canvas = renderer.canvas;
	document.body.appendChild(canvas);
}