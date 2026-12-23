/**
 * @param {number} a
 * @param {number} b
 * @param {number} s
 */
const lerp = (a, b, s) => a + (b - a) * s

class Fluid {
	/**
	 * @param {number} w
	 * @param {number} h
	 */
	constructor(w, h) {
		this.diffusionCoefficient = 0.1;

		this.W = w
		this.H = h
		this.ink = new Float32Array(w * h)
		this.next = new Float32Array(w * h)
		this.u = new Float32Array(w * h)
		this.v = new Float32Array(w * h)
		this.nextU = new Float32Array(w * h)
		this.nextV = new Float32Array(w * h)
		this.divergence = new Float32Array(w * h)
		this.pressure = new Float32Array(w * h)
		this.nextPressure = new Float32Array(w * h)
	}

	makeArray() {
		
	}

	/**
	 * @param {number} w
	 * @param {number} h
	 */
	resize(w, h) {
		this.W = w;
		this.H = h;
		this.ink = new Float32Array(w * h);
		this.next = new Float32Array(w * h);
		this.u = new Float32Array(w * h);
		this.nextU = new Float32Array(w * h);
		this.v = new Float32Array(w * h);
		this.nextV = new Float32Array(w * h);
		this.divergence = new Float32Array(w * h);
		this.pressure = new Float32Array(w * h);
		this.nextPressure = new Float32Array(w * h);
	}

	/**
	 * @param {Float32Array} a
	 * @param {number} x
	 * @param {number} y
	 */
	get(a, x, y) {
		if (!this.isInBounds(x, y)) return 0;
		return a[y * this.W + x]
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 */
	isInBounds = (x, y) => x >= 0 && x < this.W && y >= 0 && y < this.H;

	/**
	 * @param {Float32Array} a
	 * @param {number} x
	 * @param {number} y
	 */
	sample(a, x, y) {
		const x0 = Math.floor(x);
		const y0 = Math.floor(y);
		const s = x - x0;
		const t = y - y0;

		const top = lerp(this.get(a, x0, y0), this.get(a, x0 + 1, y0), s);
		const bottom = lerp(this.get(a, x0, y0 + 1), this.get(a, x0 + 1, y0 + 1), s);
		return lerp(top, bottom, t);
	}

	/** @param {(x: number, y: number, i: number)=>void} callback */
	forEach(callback) {
		for (let y = 0, i = 0; y < this.H; y++)
			for (let x = 0; x < this.W; x++, i++)
				callback(x, y, i);
	}

	diffuseVelocity() {
		const { u, v } = this;
		this.forEach((x, y, i) => {
			if (!this.isInBounds(x - 1, y - 1) || !this.isInBounds(x + 1, y + 1)) {
				this.nextU[i] = 0;
				this.nextV[i] = 0;
				return;
			}
			const [leftPos, rightPos, topPos, bottomPos] = [i - 1, i + 1, i - this.W, i + this.W];
			const uleft = u[leftPos];
			const uright = u[rightPos];
			const utop = u[topPos];
			const ubottom = u[bottomPos];
			const vleft = v[leftPos];
			const vright = v[rightPos];
			const vtop = v[topPos];
			const vbottom = v[bottomPos];

			const ua = (uleft + uright + utop + ubottom) / 4;
			this.nextU[i] = u[i] + (ua - u[i]) * this.diffusionCoefficient;


			const va = (vleft + vright + vtop + vbottom) / 4;
			this.nextV[i] = v[i] + (va - v[i]) * this.diffusionCoefficient;
		});

		;[this.u, this.nextU] = [this.nextU, u]
			;[this.v, this.nextV] = [this.nextV, v]
	}

	calculateDivergence() {
		const { u, v } = this;
		this.forEach((x, y, i) => {
			const uleft = x === 0 ? u[i] : u[i - 1];
			const uright = x === this.W - 1 ? u[i] : u[i + 1];
			const vtop = y === 0 ? v[i] : v[i - this.W];
			const vbottom = y === this.H - 1 ? v[i] : v[i + this.W];

			this.divergence[i] = (uright - uleft) / 2 + (vbottom - vtop) / 2;
		});
	}

	jacobiStep() {
		const { pressure } = this;
		this.forEach((x, y, i) => {
			const pLeft = x === 0 ? pressure[i] : pressure[i - 1];
			const pRight = x === this.W - 1 ? pressure[i] : pressure[i + 1];
			const pTop = y === 0 ? pressure[i] : pressure[i - this.W];
			const pBottom = y === this.H - 1 ? pressure[i] : pressure[i + this.W];

			this.nextPressure[i] = ((pLeft + pRight + pBottom + pTop) - this.divergence[i]) / 4
		});
		;[this.pressure, this.nextPressure] = [this.nextPressure, this.pressure]
	}

	/** @param {number} iterations */
	solvePressure(iterations) {
		this.pressure.fill(0)
		for (let i = 0; i < iterations; i++)
			this.jacobiStep();
	}

	projectVelocity() {
		const { pressure, u, v, nextU, nextV } = this;

		this.forEach((x, y, i) => {
			const [leftPos, rightPos, topPos, bottomPos] = [i - 1, i + 1, i - this.W, i + this.W];
			const pLeft = x === 0 ? pressure[i] : pressure[leftPos];
			const pRight = x === this.W - 1 ? pressure[i] : pressure[rightPos];
			const pTop = y === 0 ? pressure[i] : pressure[topPos];
			const pBottom = y === this.H - 1 ? pressure[i] : pressure[bottomPos];

			this.nextU[i] = u[i] - ((pRight - pLeft) / 2);
			this.nextV[i] = v[i] - ((pBottom - pTop) / 2);
		});

		;[this.u, this.nextU] = [nextU, u];
		;[this.v, this.nextV] = [nextV, v];

		this.calculateDivergence();
	}

	step() {
		const { u, v, ink, next, nextU, nextV } = this
		this.forEach((x, y, i) => {
			const midX = x - u[i] * 0.5;
			const midY = y - v[i] * 0.5;

			const midU = this.sample(u, midX, midY);
			const midV = this.sample(v, midX, midY);

			const fromX = x - midU;
			const fromY = y - midV;

			next[i] = this.sample(ink, fromX, fromY) * 0.999;
			nextU[i] = this.sample(u, fromX, fromY) * 0.999;
			nextV[i] = this.sample(v, fromX, fromY) * 0.999;
		});
		;[this.ink, this.next] = [next, ink]
			;[this.u, this.nextU] = [nextU, u]
			;[this.v, this.nextV] = [nextV, v]

		this.diffuseVelocity();

		this.calculateDivergence();
		this.solvePressure(20);
		this.projectVelocity();
	}

	maxDivergence() {
		let max = 0;
		for (const d of this.divergence)
			max = Math.max(max, Math.abs(d));
		return max;
	}
}

class DyedFluid extends Fluid {
	/**
	 * @param {number} width
	 * @param {number} height
	 * @param {number} channels
	 */
	constructor(width, height, channels) {
		super(width, height);
		const make = () => new Float32Array(width * DYE * height * DYE);
		this.dye = Array.from({ length: channels }, make);
		this.spare = Array.from({ length: channels }, make);
	}
}

if (typeof module !== 'undefined') {
	module.exports = Fluid
}