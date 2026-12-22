const lerp = (a, b, s) => a + (b - a) * s

class Fluid {
	constructor(W, H) {
		this.W = W
		this.H = H
		this.ink = new Float32Array(W * H)
		this.next = new Float32Array(W * H)
		this.u = new Float32Array(W * H)
		this.v = new Float32Array(W * H)
	}

	get(x, y) {
		if (x < 0 || x >= this.W || y < 0 || y >= this.H) return 0;
		return this.ink[y * this.W + x]
	}

	sample(x, y) {
		const x0 = Math.floor(x);
		const y0 = Math.floor(y);
		const s = x - x0;
		const t = y - y0;

		const top = lerp(this.get(x0, y0), this.get(x0 + 1, y0), s);
		const bottom = lerp(this.get(x0, y0 + 1), this.get(x0 + 1, y0 + 1), s);
		return lerp(top, bottom, t);
	}

	step() {
		const { W, H, u, v, ink, next } = this
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const me = y * W + x
				const fromX = x - u[me]
				const fromY = y - v[me]

				next[me] = this.sample(fromX, fromY) * 0.95;
			}
		}
		;[this.ink, this.next] = [next, ink]
	}

	draw() {
		const { W, H, ink } = this
		let line = ''
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const shades = ' .:-=+*#%@'
				line += shades[Math.round(ink[y * W + x] * 9)]
			}
			line += '\n'
		}
		console.log(line)
	}
}

const fluid = new Fluid(10, 5)
const { W, H, u, v } = fluid

u.fill(0.5)
for (let y = 0; y < H; y++) {
	u[y * W + 8] = 0
	u[y * W + 9] = 0
}
for (let y = 3; y < H; y++) {
	u[y * W + 7] = 0
	v[y * W + 7] = 1
}
fluid.ink[23] = 1

process.stdin.setRawMode(true)
process.stdout.write('\x1b[?1002h\x1b[?1006h')

let last = {x: 0, y: 0};

process.stdin.on('data', d => {
	const s = d.toString()

	if (s === '\x03') {
		process.stdout.write('\x1b[?1002l\x1b[?1006l')
		process.exit()
	}
	if (s === ' ') {
		fluid.step()
		console.clear()
		fluid.draw()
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
		if (button === 32 && last) {
			fluid.u[i] = x - last.x
			fluid.v[i] = y - last.y
		}
	}
	last = { x, y }

	console.clear()
	fluid.draw()
})

fluid.draw()