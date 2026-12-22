const lerp = (a, b, s) => a + (b - a) * s

class Fluid {
	constructor(W, H) {
		this.W = W
		this.H = H
		this.ink = new Float32Array(W * H)
		this.next = new Float32Array(W * H)
		this.u = new Float32Array(W * H)
		this.v = new Float32Array(W * H)
		this.nextU = new Float32Array(W * H)
		this.nextV = new Float32Array(W * H)
	}

	/**
	 * @param {Float32Array} a
	 * @param {number} x
	 * @param {number} y
	 */
	get(a, x, y) {
		if (this.isInBounds(x, y)) return 0;
		return a[y * this.W + x]
	}

	isInBounds = (x, y) => x < 0 || x >= this.W || y < 0 || y >= this.H;

	sample(a, x, y) {
		const x0 = Math.floor(x);
		const y0 = Math.floor(y);
		const s = x - x0;
		const t = y - y0;

		const top = lerp(this.get(a, x0, y0), this.get(a, x0 + 1, y0), s);
		const bottom = lerp(this.get(a, x0, y0 + 1), this.get(a, x0 + 1, y0 + 1), s);
		return lerp(top, bottom, t);
	}

	step() {
		const { W, H, u, v, ink, next, nextU, nextV } = this
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const me = y * W + x
				const fromX = x - u[me]
				const fromY = y - v[me]

				next[me] = this.sample(ink, fromX, fromY) * 0.999;
				nextU[me] = this.sample(u, fromX, fromY) * 0.999;
				nextV[me] = this.sample(v, fromX, fromY) * 0.999;
			}
		}
		;[this.ink, this.next] = [next, ink]
		;[this.u, this.nextU] = [nextU, u]
		;[this.v, this.nextV] = [nextV, v]
	}

	// draw() {
	// 	const { W, H, ink } = this
	// 	let line = ''
	// 	for (let y = 0; y < H; y++) {
	// 		for (let x = 0; x < W; x++) {
	// 			const shades = ' .:-=+*#%@'
	// 			line += shades[Math.round(ink[y * W + x] * 9)]
	// 		}
	// 		line += '\n'
	// 	}
	// 	console.log(line)
	// }

	resize(W, H) {
		this.W = W
		this.H = H
		this.ink = new Float32Array(W * H)
		this.next = new Float32Array(W * H)
		this.u = new Float32Array(W * H)
		this.nextU = new Float32Array(W * H)
		this.v = new Float32Array(W * H)
		this.nextV = new Float32Array(W * H)
	}
}

if (typeof module !== 'undefined') {
    module.exports = Fluid
}