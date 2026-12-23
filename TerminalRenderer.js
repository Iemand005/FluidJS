const DyedFluid = require("./Fluid.js")


const fluid = new DyedFluid(20, 10, 1)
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
	// console.clear()
	draw()
}

resize()
process.stdout.on('resize', resize)

/** @type {{ x: number; y: number; } | null} */
let last = {x: 0, y: 0};

/**
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 */
function manhattan2D(x1, y1, x2, y2) {
  return Math.abs(x2 - x1) + Math.abs(y2 - y1);
}

function draw() {
	const { W, H, dye } = fluid;
	let line = ''
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const shades = ' .:-=+*#%@'
			line += shades[Math.round(dye[0][y * W + x] * 9)]
		}
		line += '\n'
	}
	console.log(line)
}

process.stdin.on('data', d => {
	// console.log(JSON.stringify(d.toString()))
	// return
	const s = d.toString()

	if (s === '\x03') {
		process.stdout.write('\x1b[?1002l\x1b[?1006l\x1b[?25h')
		process.exit()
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
	if (fluid.isInBounds(x, y)) {
		// console.log("hi")
		const i = y * W + x
		fluid.ink[i] = 1

		if (button === 32 && last) for (let offX = x - 2; offX <= x + 2; offX++) for (let offY = y - 2; offY <= y + 2; offY++) if (fluid.isInBounds(offX, offY)) {
			const i = offY * W + offX
			fluid.ink[i] = 1 / Math.max(1, manhattan2D(x, y, offX, offY))
			fluid.u[i] += x - last.x
			fluid.v[i] += y - last.y
		}
	}
	last = { x, y }

	render()
})

setInterval(() => {
	fluid.step()
	render()
}, 16)
