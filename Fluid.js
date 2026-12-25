const USE_GAUSS_SEIDEL = true;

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
		const W = this.W, H = this.H;
		const x0 = Math.floor(x);
		const y0 = Math.floor(y);
		const s = x - x0;
		const t = y - y0;
		const g00 = (x0 >= 0 && x0 < W && y0 >= 0 && y0 < H) ? a[y0 * W + x0] : 0;
		const g10 = (x0 + 1 >= 0 && x0 + 1 < W && y0 >= 0 && y0 < H) ? a[y0 * W + (x0 + 1)] : 0;
		const g01 = (x0 >= 0 && x0 < W && y0 + 1 >= 0 && y0 + 1 < H) ? a[(y0 + 1) * W + x0] : 0;
		const g11 = (x0 + 1 >= 0 && x0 + 1 < W && y0 + 1 >= 0 && y0 + 1 < H) ? a[(y0 + 1) * W + (x0 + 1)] : 0;
		const top = g00 + (g10 - g00) * s;
		const bottom = g01 + (g11 - g01) * s;
		return top + (bottom - top) * t;
	}

	/** @param {(x: number, y: number, i: number)=>void} callback */
	forEach(callback) {
		for (let y = 0, i = 0; y < this.H; y++)
			for (let x = 0; x < this.W; x++, i++)
				callback(x, y, i);
	}

	diffuseVelocity() {
		const u = this.u, v = this.v, nextU = this.nextU, nextV = this.nextV;
		const W = this.W, H = this.H, viscosity = this.viscosity;

		if (viscosity > 0) {
			for (let y = 0, i = 0; y < H; y++) {
				for (let x = 0; x < W; x++, i++) {
					if (x === 0 || x === W - 1 || y === 0 || y === H - 1) {
						nextU[i] = u[i];
						nextV[i] = v[i];
					} else {
						const ua = (u[i - 1] + u[i + 1] + u[i - W] + u[i + W]) * 0.25;
						const va = (v[i - 1] + v[i + 1] + v[i - W] + v[i + W]) * 0.25;
						nextU[i] = u[i] + (ua - u[i]) * viscosity;
						nextV[i] = v[i] + (va - v[i]) * viscosity;
					}
				}
			}
			this.u = nextU; this.nextU = u;
			this.v = nextV; this.nextV = v;
		}

		const uu = this.u, vv = this.v;
		for (let y = 0, i = 0; y < H; y++) {
			for (let x = 0; x < W; x++, i++) {
				if (x === 0 || x === W - 1) uu[i] = 0;
				if (y === 0 || y === H - 1) vv[i] = 0;
			}
		}
	}

	calculateDivergence() {
		const u = this.u, v = this.v, div = this.divergence;
		const W = this.W, H = this.H;
		for (let y = 0, i = 0; y < H; y++) {
			for (let x = 0; x < W; x++, i++) {
				const uleft = x === 0 ? u[i] : u[i - 1];
				const uright = x === W - 1 ? u[i] : u[i + 1];
				const vtop = y === 0 ? v[i] : v[i - W];
				const vbottom = y === H - 1 ? v[i] : v[i + W];
				div[i] = (uright - uleft) * 0.5 + (vbottom - vtop) * 0.5;
			}
		}
	}

	jacobiStep() {
		const pressure = this.pressure;
		const W = this.W, H = this.H;
		const div = this.divergence;
		const next = this.nextPressure;
		for (let y = 0, i = 0; y < H; y++) {
			for (let x = 0; x < W; x++, i++) {
				const pLeft = x === 0 ? pressure[i] : pressure[i - 1];
				const pRight = x === W - 1 ? pressure[i] : pressure[i + 1];
				const pTop = y === 0 ? pressure[i] : pressure[i - W];
				const pBottom = y === H - 1 ? pressure[i] : pressure[i + W];
				next[i] = (pLeft + pRight + pBottom + pTop - div[i]) * 0.25;
			}
		}
		const tmp = this.pressure;
		this.pressure = this.nextPressure;
		this.nextPressure = tmp;
	}

	solvePressure(iterations = 24) {
		const { W, H } = this;
		let p = this.pressure, q = this.nextPressure;
		const div = this.divergence;
		for (let i = 0; i < p.length; i++) p[i] *= 0.8;
		for (let n = 0; n < iterations; n++) {
			for (let y = 0, i = 0; y < H; y++) {
				const up = y > 0 ? -W : 0, down = y < H - 1 ? W : 0;
				for (let x = 0; x < W; x++, i++) {
					q[i] = (p[x > 0 ? i - 1 : i] + p[x < W - 1 ? i + 1 : i] + p[i + up] + p[i + down] - div[i]) * 0.25;
				}
			}
			const tmp = p; p = q; q = tmp;
		}
		this.pressure = p;
		this.nextPressure = q;
	}

	solvePressureGaussSeidel(iterations = 10) {
		const p = this.pressure;
		const div = this.divergence;
		const W = this.W, H = this.H;
		for (let i = 0; i < p.length; i++) p[i] *= 0.8;
		for (let n = 0; n < iterations; n++) {
			for (let y = 0, i = 0; y < H; y++) {
				for (let x = 0; x < W; x++, i++) {
					const pLeft = x === 0 ? p[i] : p[i - 1];
					const pRight = x === W - 1 ? p[i] : p[i + 1];
					const pTop = y === 0 ? p[i] : p[i - W];
					const pBottom = y === H - 1 ? p[i] : p[i + W];
					p[i] = (pLeft + pRight + pTop + pBottom - div[i]) * 0.25;
				}
			}
		}
	}

	projectVelocity() {
		const pressure = this.pressure, u = this.u, v = this.v, nextU = this.nextU, nextV = this.nextV;
		const W = this.W, H = this.H;

		for (let y = 0, i = 0; y < H; y++) {
			for (let x = 0; x < W; x++, i++) {
				const pLeft = x === 0 ? pressure[i] : pressure[i - 1];
				const pRight = x === W - 1 ? pressure[i] : pressure[i + 1];
				const pTop = y === 0 ? pressure[i] : pressure[i - W];
				const pBottom = y === H - 1 ? pressure[i] : pressure[i + W];

				nextU[i] = u[i] - (pRight - pLeft) * 0.5;
				nextV[i] = v[i] - (pBottom - pTop) * 0.5;
			}
		}

		this.u = nextU; this.nextU = u;
		this.v = nextV; this.nextV = v;
	}

	step() {
		const u = this.u, v = this.v, nextU = this.nextU, nextV = this.nextV;
		const W = this.W, H = this.H;

		for (let y = 0, i = 0; y < H; y++) {
			for (let x = 0; x < W; x++, i++) {
				let mx = x - u[i] * 0.5;
				let my = y - v[i] * 0.5;

				let ux0 = Math.floor(mx), uy0 = Math.floor(my);
				let us = mx - ux0, ut = my - uy0;
				let u00 = (ux0 >= 0 && ux0 < W && uy0 >= 0 && uy0 < H) ? u[uy0 * W + ux0] : 0;
				let u10 = (ux0 + 1 >= 0 && ux0 + 1 < W && uy0 >= 0 && uy0 < H) ? u[uy0 * W + (ux0 + 1)] : 0;
				let u01 = (ux0 >= 0 && ux0 < W && uy0 + 1 >= 0 && uy0 + 1 < H) ? u[(uy0 + 1) * W + ux0] : 0;
				let u11 = (ux0 + 1 >= 0 && ux0 + 1 < W && uy0 + 1 >= 0 && uy0 + 1 < H) ? u[(uy0 + 1) * W + (ux0 + 1)] : 0;
				let topU = u00 + (u10 - u00) * us;
				let botU = u01 + (u11 - u01) * us;
				let midU = topU + (botU - topU) * ut;

				let v00 = (ux0 >= 0 && ux0 < W && uy0 >= 0 && uy0 < H) ? v[uy0 * W + ux0] : 0;
				let v10 = (ux0 + 1 >= 0 && ux0 + 1 < W && uy0 >= 0 && uy0 < H) ? v[uy0 * W + (ux0 + 1)] : 0;
				let v01 = (ux0 >= 0 && ux0 < W && uy0 + 1 >= 0 && uy0 + 1 < H) ? v[(uy0 + 1) * W + ux0] : 0;
				let v11 = (ux0 + 1 >= 0 && ux0 + 1 < W && uy0 + 1 >= 0 && uy0 + 1 < H) ? v[(uy0 + 1) * W + (ux0 + 1)] : 0;
				let topV = v00 + (v10 - v00) * us;
				let botV = v01 + (v11 - v01) * us;
				let midV = topV + (botV - topV) * ut;

				let fromX = x - midU;
				let fromY = y - midV;

				let fx0 = Math.floor(fromX), fy0 = Math.floor(fromY);
				let fs = fromX - fx0, ft = fromY - fy0;
				let fu00 = (fx0 >= 0 && fx0 < W && fy0 >= 0 && fy0 < H) ? u[fy0 * W + fx0] : 0;
				let fu10 = (fx0 + 1 >= 0 && fx0 + 1 < W && fy0 >= 0 && fy0 < H) ? u[fy0 * W + (fx0 + 1)] : 0;
				let fu01 = (fx0 >= 0 && fx0 < W && fy0 + 1 >= 0 && fy0 + 1 < H) ? u[(fy0 + 1) * W + fx0] : 0;
				let fu11 = (fx0 + 1 >= 0 && fx0 + 1 < W && fy0 + 1 >= 0 && fy0 + 1 < H) ? u[(fy0 + 1) * W + (fx0 + 1)] : 0;
				let topFU = fu00 + (fu10 - fu00) * fs;
				let botFU = fu01 + (fu11 - fu01) * fs;
				nextU[i] = (topFU + (botFU - topFU) * ft) * 0.999;

				let fv00 = (fx0 >= 0 && fx0 < W && fy0 >= 0 && fy0 < H) ? v[fy0 * W + fx0] : 0;
				let fv10 = (fx0 + 1 >= 0 && fx0 + 1 < W && fy0 >= 0 && fy0 < H) ? v[fy0 * W + (fx0 + 1)] : 0;
				let fv01 = (fx0 >= 0 && fx0 < W && fy0 + 1 >= 0 && fy0 + 1 < H) ? v[(fy0 + 1) * W + fx0] : 0;
				let fv11 = (fx0 + 1 >= 0 && fx0 + 1 < W && fy0 + 1 >= 0 && fy0 + 1 < H) ? v[(fy0 + 1) * W + (fx0 + 1)] : 0;
				let topFV = fv00 + (fv10 - fv00) * fs;
				let botFV = fv01 + (fv11 - fv01) * fs;
				nextV[i] = (topFV + (botFV - topFV) * ft) * 0.999;
			}
		}

		this.u = nextU; this.nextU = u;
		this.v = nextV; this.nextV = v;

		this.diffuseVelocity();

		this.calculateDivergence();
		if (USE_GAUSS_SEIDEL) this.solvePressureGaussSeidel(10);
		else this.solvePressure(20);
		this.projectVelocity();
	}

	maxDivergence() {
		this.calculateDivergence();
		let max = 0;
		const d = this.divergence;
		for (let i = 0; i < d.length; i++) {
			const a = d[i] < 0 ? -d[i] : d[i];
			if (a > max) max = a;
		}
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
		this.splatRadius = 6;
		const make = () => new Float32Array(width * scale * height * scale);
		this.dye = Array.from({ length: channels }, make);
		this.spare = Array.from({ length: channels }, make);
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

	swirl(amount = 0.15) {
		const { u, v, curl: c, W, H } = this;
		for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
			const i = y * W + x;
			c[i] = (v[i + 1] - v[i - 1] - u[i + W] + u[i - W]) * 0.5;
		}
		for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
			const i = y * W + x;
			const gx = (Math.abs(c[i + 1]) - Math.abs(c[i - 1])) * 0.5;
			const gy = (Math.abs(c[i + W]) - Math.abs(c[i - W])) * 0.5;
			const k = amount * c[i] / (Math.hypot(gx, gy) + 1e-5);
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
		const W = this.W, H = this.H, scale = this.scale;
		const r = radius * 2;

		{
			const w = W, h = H;
			const cx0 = Math.max(0, Math.floor(x - r));
			const cx1 = Math.min(w - 1, Math.floor(x + r));
			const cy0 = Math.max(0, Math.floor(y - r));
			const cy1 = Math.min(h - 1, Math.floor(y + r));
			const wX = new Float32Array(cx1 - cx0 + 1);
			const wY = new Float32Array(cy1 - cy0 + 1);
			for (let i = 0; i < wX.length; i++) {
				const d = (cx0 + i) - x;
				wX[i] = Math.exp(-(d * d) / (radius * radius));
			}
			for (let i = 0; i < wY.length; i++) {
				const d = (cy0 + i) - y;
				wY[i] = Math.exp(-(d * d) / (radius * radius));
			}
			for (let j = 0; j < wY.length; j++) {
				const wy = wY[j];
				const cy = cy0 + j;
				for (let i = 0; i < wX.length; i++) {
					const k = wX[i] * wy;
					const cx = cx0 + i;
					const idx = cy * w + cx;
					this.u[idx] += dx * k;
					this.v[idx] += dy * k;
				}
			}
		}

		{
			const w = W * scale, h = H * scale;
			const cx = x * scale, cy = y * scale;
			const rr = radius * scale;
			const r2 = rr * 2;
			const cx0 = Math.max(0, Math.floor(cx - r2));
			const cx1 = Math.min(w - 1, Math.floor(cx + r2));
			const cy0 = Math.max(0, Math.floor(cy - r2));
			const cy1 = Math.min(h - 1, Math.floor(cy + r2));
			const wX = new Float32Array(cx1 - cx0 + 1);
			const wY = new Float32Array(cy1 - cy0 + 1);
			for (let i = 0; i < wX.length; i++) {
				const d = (cx0 + i) - cx;
				wX[i] = Math.exp(-(d * d) / (rr * rr));
			}
			for (let i = 0; i < wY.length; i++) {
				const d = (cy0 + i) - cy;
				wY[i] = Math.exp(-(d * d) / (rr * rr));
			}
			for (let j = 0; j < wY.length; j++) {
				const wy = wY[j];
				const yy = cy0 + j;
				for (let i = 0; i < wX.length; i++) {
					const k = wX[i] * wy;
					const xx = cx0 + i;
					const idx = yy * w + xx;
					for (let n = 0; n < this.dye.length; n++)
						this.dye[n][idx] = Math.min(2, this.dye[n][idx] + color[n] * k);
				}
			}
		}
	}

	moveDye() {
		const { u, v, W, H, dye, spare, scale, fade } = this;
		const nChannels = dye.length;

		if (scale === 1) {
			for (let y = 0, i = 0; y < H; y++) {
				for (let x = 0; x < W; x++, i++) {
					let fx = x - u[i];
					let fy = y - v[i];
					fx = fx < 0 ? 0 : fx > W - 1.001 ? W - 1.001 : fx;
					fy = fy < 0 ? 0 : fy > H - 1.001 ? H - 1.001 : fy;

					const x0 = fx | 0, y0 = fy | 0;
					const s = fx - x0, t = fy - y0;
					const p = y0 * W + x0;
					const a = (1 - s) * (1 - t) * fade;
					const b = s * (1 - t) * fade;
					const c = (1 - s) * t * fade;
					const d = s * t * fade;

					for (let n = 0; n < nChannels; n++) {
						const from = dye[n];
						spare[n][i] = from[p] * a + from[p + 1] * b + from[p + W] * c + from[p + W + 1] * d;
					}
				}
			}
			this.dye = spare;
			this.spare = dye;
			return;
		}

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

				for (let n = 0; n < nChannels; n++) {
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