const DyedFluid = require("./Fluid.js")

const SHADES = ' .:-=+*#%@'

class TerminalFluid {
	/** @type {DyedFluid} */
	fluid

	/** last mouse position, null when the button is up
	 * @type {{ x: number; y: number } | null} */
	last = null

	constructor() {
		this.resize()

		process.stdin.setRawMode(true)
		// mouse drag reporting on, cursor hidden, screen cleared
		process.stdout.write('\x1b[?1002h\x1b[?1006h\x1b[?25l\x1b[2J')

		process.stdout.on('resize', this.resize)
		process.stdin.on('data', this.onData)

		setInterval(() => {
			this.fluid.step()
			this.render()
		}, 16)
	}

	// a new fluid gets every array the right size
	resize = () => {
		const w = process.stdout.columns, h = process.stdout.rows - 1
		// 1 channel, 1 dye cell per character
		this.fluid = new DyedFluid(w, h, 1, 1, 0.999)
		this.last = null
		process.stdout.write('\x1b[2J')
	}

	/** @param {Buffer} data */
	onData = (data) => {
		const s = data.toString()
		if (s === '\x03') this.quit()

		// one chunk can hold several mouse events
		for (const m of s.matchAll(/\x1b\[<(\d+);(\d+);(\d+)([Mm])/g)) {
			const button = Number(m[1])
			const x = Number(m[2]) - 1
			const y = Number(m[3]) - 1

			if (m[4] === 'm') this.last = null           // released
			else if (button === 0 || button === 32) {    // left press or drag
				this.paint(x, y, button === 32)
				this.last = { x, y }
			}
		}
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {boolean} dragging
	 */
	paint(x, y, dragging) {
		const { fluid, last } = this
		const { W, u, v } = fluid
		const dye = fluid.dye[0]

		if (!fluid.isInBounds(x, y)) return
		dye[y * W + x] = 1
		if (!dragging || !last) return

		const dx = x - last.x, dy = y - last.y
		for (let cy = y - 2; cy <= y + 2; cy++)
			for (let cx = x - 2; cx <= x + 2; cx++) {
				if (!fluid.isInBounds(cx, cy)) continue
				const i = cy * W + cx
				const distance = Math.abs(cx - x) + Math.abs(cy - y)
				dye[i] = Math.max(dye[i], 1 / Math.max(1, distance))
				u[i] += dx
				v[i] += dy
			}
	}

	render() {
		const { W, H } = this.fluid
		const dye = this.fluid.dye[0]
		const top = SHADES.length - 1
		let frame = '\x1b[H'
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++)
				frame += SHADES[Math.round(Math.min(1, dye[y * W + x]) * top)]
			frame += '\n'
		}
		process.stdout.write(frame)
	}

	quit() {
		process.stdout.write('\x1b[?1002l\x1b[?1006l\x1b[?25h')
		process.exit()
	}
}

new TerminalFluid()
