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

const fluid = new Fluid(20, 10)
const { W, H, u, v } = fluid

process.stdin.setRawMode(true)
process.stdout.write('\x1b[?1002h\x1b[?1006h')
process.stdout.write('\x1b[?25l')

function resize() {
	fluid.W = process.stdout.columns
	fluid.H = process.stdout.rows - 1
	fluid.resize(fluid.W, fluid.H)
}

function render() {
	process.stdout.write('\x1b[H')
	fluid.draw()
}

resize()
process.stdout.on('resize', resize)

let last = {x: 0, y: 0};

function manhattan2D(x1, y1, x2, y2) {
  return Math.abs(x2 - x1) + Math.abs(y2 - y1);
}

process.stdin.on('data', d => {
	const s = d.toString()

	if (s === '\x03') {
		process.stdout.write('\x1b[?1002l\x1b[?1006l\x1b[?25h')
		process.exit()
	}
	if (s === ' ') {
		fluid.step()
		render()
		return
	}

	const m = s.match(/\[<(\d+);(\d+);(\d+)([Mm])/)
	if (!m) return

	const button = Number(m[1])
	const x = Number(m[2]) - 1
	const y = Number(m[3]) - 1

	if (m[4] === 'm') {                 // released
		last = null
		return
	}
	if (button !== 0 && button !== 32) return   // left button only

	const { W, H } = fluid
	if (x >= 0 && x < W && y >= 0 && y < H) {
		const i = y * W + x
		fluid.ink[i] = 1

		for (let offX = -2; offX <= 2; offX++) for (let offY = -2; offY <= 2; offY++) if (fluid.isInBounds(offX, offY)) {
			const i = offY * W + offX
			fluid.ink[i] = 10 / manhattan2D(x, y, offX, offY);
		}
		if (button === 32 && last) {
			fluid.u[i] = x - last.x
			fluid.v[i] = y - last.y
		}
	}
	last = { x, y }

	render()
})

// fluid.draw()

setInterval(() => {
	fluid.step()
	render()
}, 100)

if (typeof module !== 'undefined') {
    module.exports = Fluid
}