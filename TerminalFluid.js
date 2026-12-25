const DyedFluid = require("./Fluid.js")

const SHADES = ' .:-=+*#%@'

// tweak these to change the feel
const FORCE = 1       // how hard the mouse pushes
const DRAG = 1        // velocity kept each step: lower = settles sooner
const FADE = 0.999    // dye kept each step
const FPS = 60

class TerminalFluid {

	/**
	 * @param {number} channels
	 * @param {boolean} solid blocks instead of characters
	 */
	constructor(channels, solid) {
		this.channels = channels
		this.solid = solid
		this.fluid = this.resize();
		
		/**  @type {{ x: number; y: number } | null} */
		this.lastMousePos = null;

		process.stdin.setRawMode(true)
		// mouse drag reporting on, cursor hidden, screen cleared
		process.stdout.write('\x1b[?1002h\x1b[?1006h\x1b[?25l\x1b[?7l\x1b[2J')

		process.stdout.on('resize', this.resize)
		process.stdin.on('data', this.onData)

		setInterval(() => this.tick(), 1000 / FPS)
		
		this.lastColor = ''
	}

	tick() {
		const { u, v } = this.fluid
		for (let i = 0; i < u.length; i++) {
			u[i] *= DRAG
			v[i] *= DRAG
		}
		this.fluid.step()
		this.render()
	}

	// a new fluid gets every array the right size
	resize() {
		const w = process.stdout.columns, h = process.stdout.rows
		// 1 dye cell per character
		const fluid = new DyedFluid(w, h, this.channels, 1, FADE)
		this.lastMousePos = null
		process.stdout.write('\x1b[2J');
		this.fluid = fluid;
		return fluid;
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

			if (m[4] === 'm') this.lastMousePos = null           // released
			else if (button === 0 || button === 32) {    // left press or drag
				if (button === 0) this.newStroke()
				this.paint(x, y, button === 32)
				this.lastMousePos = { x, y }
			}
		}
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {boolean} dragging
	 */
	paint(x, y, dragging) {
		const { fluid, lastMousePos: last } = this
		const { W, u, v, dye } = fluid
		const ink = this.ink()
		const moving = dragging && last
		const dx = moving ? x - last.x : 0
		const dy = moving ? y - last.y : 0

		for (let cy = y - 2; cy <= y + 2; cy++)
			for (let cx = x - 2; cx <= x + 2; cx++) {
				if (!fluid.isInBounds(cx, cy)) continue
				const i = cy * W + cx
				// 1 at the pointer, fading outwards
				const k = 1 / (1 + Math.abs(cx - x) + Math.abs(cy - y))
				for (let n = 0; n < dye.length; n++)
					dye[n][i] = Math.max(dye[n][i], ink[n] * k)
				u[i] += dx * FORCE
				v[i] += dy * FORCE
			}
	}

	render() {
		const { W, H } = this.fluid
		let frame = '\x1b[H'
		this.lastColor = ''
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++)
				frame += this.cell(y * W + x)
			if (y < H - 1) frame += '\n'
		}
		process.stdout.write(frame + '\x1b[0m')
	}

	/** @param {number} value */
	shade(value) {
		return SHADES[Math.round(Math.min(1, value) * (SHADES.length - 1))]
	}

	/**
	 * a solid block in the given colour, each value 0 to 1
	 * @param {number} r
	 * @param {number} g
	 * @param {number} b
	 */
	block(r, g, b) {
		// rounded to steps of 8 so neighbours share colours and frames stay small
		/** @param {number} value */
		const byte = value => Math.round(Math.min(1, value) * 31) * 8
		const R = byte(r), G = byte(g), B = byte(b)
		if (R + G + B === 0) return ' '
		return this.color(R, G, B) + '█'
	}

	/**
	 * escape code, only when the colour changes (needs truecolor)
	 * @param {number} r
	 * @param {number} g
	 * @param {number} b
	 */
	color(r, g, b) {
		const code = `\x1b[38;2;${r};${g};${b}m`
		if (code === this.lastColor) return ''
		this.lastColor = code
		return code
	}

	// subclasses decide what gets painted and how it looks
	newStroke() {}

	/** @returns {number[]} one value per channel */
	ink() { throw new Error('ink() not implemented') }

	/** @param {number} i @returns {string} */
	cell(i) { throw new Error('cell() not implemented') }

	quit() {
		process.stdout.write('\x1b[0m\x1b[?1002l\x1b[?1006l\x1b[?7h\x1b[?25h')
		process.exit()
	}
}

class MonoTerminalFluid extends TerminalFluid {
	constructor(solid = false) {
		super(1, solid)
	}

	ink() {
		return [1]
	}

	/** @param {number} i */
	cell(i) {
		const value = this.fluid.dye[0][i]
		return this.solid ? this.block(value, value, value) : this.shade(value)
	}
}

class ColorTerminalFluid extends TerminalFluid {
	constructor(solid = false) {
		super(3, solid)
		this.hue = 0
	}

	// each new click gets a new colour
	newStroke() {
		this.hue += 1.7
	}

	ink() {
		return [0, 2, 4].map((k) => (0.5 + 0.5 * Math.cos(this.hue + k)) ** 2)
	}

	/** @param {number} i */
	cell(i) {
		const [r, g, b] = this.fluid.dye
		if (this.solid) return this.block(r[i], g[i], b[i])

		const max = Math.max(r[i], g[i], b[i])
		const char = this.shade(max)
		if (char === ' ') return char
		// character shows brightness, escape code shows hue (needs truecolor)
		const k = 255 / max
		return this.color(r[i] * k | 0, g[i] * k | 0, b[i] * k | 0) + char
	}
}

// node TerminalFluid.js [color] [solid]
const solid = process.argv.includes('solid')
if (process.argv.includes('color')) new ColorTerminalFluid(solid)
else new MonoTerminalFluid(solid)