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
		this.viscosity = 0;

		this.W = w;
		this.H = h;
		// this.ink = this.makeArray();
		// this.next = this.makeArray();
		this.u = this.makeArray();
		this.v = this.makeArray();
		this.nextU = this.makeArray();
		this.nextV = this.makeArray();
		this.divergence = this.makeArray();
		this.pressure = this.makeArray();
		this.nextPressure = this.makeArray();
	}

	makeArray = () => new Float32Array(this.W * this.H);

	/**
	 * @param {number} w
	 * @param {number} h
	 */
	resize(w, h) {
		this.W = w;
		this.H = h;
		// this.ink = this.makeArray();
		// this.next = this.makeArray();
		this.u = this.makeArray();
		this.nextU = this.makeArray();
		this.v = this.makeArray();
		this.nextV = this.makeArray();
		this.divergence = this.makeArray();
		this.pressure = this.makeArray();
		this.nextPressure = this.makeArray();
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
		const { u, v, nextU, nextV, W, H, viscosity } = this;

		if (viscosity > 0) {
			this.forEach((x, y, i) => {
				if (x === 0 || x === W - 1 || y === 0 || y === H - 1) {
					nextU[i] = u[i];
					nextV[i] = v[i];
					return;
				}
				const ua = (u[i - 1] + u[i + 1] + u[i - W] + u[i + W]) / 4;
				const va = (v[i - 1] + v[i + 1] + v[i - W] + v[i + W]) / 4;
				nextU[i] = u[i] + (ua - u[i]) * viscosity;
				nextV[i] = v[i] + (va - v[i]) * viscosity;
			});
			this.u = nextU; this.nextU = u;
			this.v = nextV; this.nextV = v;
		}

		// no flow through walls
		this.forEach((x, y, i) => {
			if (x === 0 || x === W - 1) this.u[i] = 0;
			if (y === 0 || y === H - 1) this.v[i] = 0;
		});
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
	solvePressure(iterations = 24) {
		const { W, H } = this;
		let p = this.pressure, q = this.nextPressure;
		for (let i = 0; i < p.length; i++) p[i] *= 0.8;
		for (let n = 0; n < iterations; n++) {
			for (let y = 0, i = 0; y < H; y++) {
				const up = y > 0 ? -W : 0, down = y < H - 1 ? W : 0;
				for (let x = 0; x < W; x++, i++)
					q[i] = (p[x > 0 ? i - 1 : i] + p[x < W - 1 ? i + 1 : i] + p[i + up] + p[i + down] - this.divergence[i]) / 4;
			}
			[p, q] = [q, p];
		}
		this.pressure = p;
		this.nextPressure = q;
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
		const { u, v, nextU, nextV } = this
		this.forEach((x, y, i) => {
			const midX = x - u[i] * 0.5;
			const midY = y - v[i] * 0.5;

			const midU = this.sample(u, midX, midY);
			const midV = this.sample(v, midX, midY);

			const fromX = x - midU;
			const fromY = y - midV;

			nextU[i] = this.sample(u, fromX, fromY) * 0.999;
			nextV[i] = this.sample(v, fromX, fromY) * 0.999;
		});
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
	constructor(width, height, channels = 3, scale = 2, fade = 0.99) {
		super(width, height);
		this.scale = scale;
		this.fade = fade;
		const make = () => new Float32Array(width * scale * height * scale);
		this.dye = [];
		this.spare = [];

		for (var i = 0; i < channels; i++) {
			this.dye.push(make());
			this.spare.push(make());
		}
		this.curl = this.makeArray();
	}

	/**
	 * @param {number} w
	 * @param {number} h
	 */
	resize(w, h) {
		super.resize(w, h);
		const make = () => new Float32Array(w * this.scale * h * this.scale);
		this.dye = this.dye.map(make);
		this.spare = this.spare.map(make);
	}

	step() {
		super.step();
		this.moveDye();
	}

	// swirl boost (vorticity confinement)
	swirl() {
		const { u, v, curl: c, W, H } = this;
		for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
			const i = y * W + x;
			c[i] = (v[i + 1] - v[i - 1] - u[i + W] + u[i - W]) / 2;
		}
		for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
			const i = y * W + x;
			const gx = (Math.abs(c[i + 1]) - Math.abs(c[i - 1])) / 2;
			const gy = (Math.abs(c[i + W]) - Math.abs(c[i - W])) / 2;
			const k = SWIRL * c[i] / (Math.hypot(gx, gy) + 1e-5);
			u[i] += gy * k;
			v[i] -= gx * k;
		}
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} dx
	 * @param {number} dy
	 * @param {number[]} color
	 * @param {number} radius
	 */
	splat(x, y, dx, dy, color, radius = 6) {
		const { W, H, scale } = this;
		this.brush(x, y, radius, W, H, (i, k) => {
			this.u[i] += dx * k;
			this.v[i] += dy * k;
		});
		this.brush(x * scale, y * scale, radius * scale, W * scale, H * scale, (i, k) => {
			for (let n = 0; n < this.dye.length; n++)
				this.dye[n][i] = Math.min(2, this.dye[n][i] + color[n] * k);
		});
	}

	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} radius
	 * @param {number} w
	 * @param {number} h
	 * @param {(i: number, k: number) => void} paint
	 */
	brush(x, y, radius, w, h, paint) {
		const r = radius * 2;
		for (let cy = Math.max(0, Math.floor(y - r)); cy <= Math.min(h - 1, y + r); cy++)
			for (let cx = Math.max(0, Math.floor(x - r)); cx <= Math.min(w - 1, x + r); cx++)
				paint(cy * w + cx, Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / (radius * radius)));
	}

	moveDye() {
		const { u, v, W, H, dye, spare, scale, fade } = this;
		const w = W * scale, h = H * scale;
		const maxX = w - 1.001, maxY = h - 1.001;

		for (let y = 0, i = 0; y < h; y++) {
			const vy = Math.max(0, Math.min(H - 1.001, (y + 0.5) / scale - 0.5));
			const j = vy | 0, tv = vy - j, row = j * W;

			for (let x = 0; x < w; x++, i++) {
				const vx = Math.max(0, Math.min(W - 1.001, (x + 0.5) / scale - 0.5));
				const k = vx | 0, sv = vx - k, q = row + k;
				const wa = (1 - sv) * (1 - tv), wb = sv * (1 - tv);
				const wc = (1 - sv) * tv, wd = sv * tv;

				let fx = x - (u[q] * wa + u[q + 1] * wb + u[q + W] * wc + u[q + W + 1] * wd) * scale;
				let fy = y - (v[q] * wa + v[q + 1] * wb + v[q + W] * wc + v[q + W + 1] * wd) * scale;
				fx = fx < 0 ? 0 : fx > maxX ? maxX : fx;
				fy = fy < 0 ? 0 : fy > maxY ? maxY : fy;

				const x0 = fx | 0, y0 = fy | 0, s = fx - x0, t = fy - y0;
				const p = y0 * w + x0;
				const a = (1 - s) * (1 - t) * fade, b = s * (1 - t) * fade;
				const c = (1 - s) * t * fade, d = s * t * fade;

				for (let n = 0; n < dye.length; n++) {
					const from = dye[n];
					spare[n][i] = from[p] * a + from[p + 1] * b + from[p + w] * c + from[p + w + 1] * d;
				}
			}
		}
		this.dye = spare;
		this.spare = dye;
	}
}

if (typeof module !== 'undefined') {
	module.exports = DyedFluid
}