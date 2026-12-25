// Advanced layer on top of CanvasFluid.js.
// Load this file after CanvasFluid.js.

class AdvancedFluid {
	constructor(renderer) {
		this.renderer = renderer;
		this.fluid = renderer.fluid;
		this.settings = {
			force: 0.2,
			viscosity: 0.45,
			buoyancy: 0.1,
			accelScale: 0.1,
			glow: (typeof window !== "undefined" && !!window.__fluidGlow),
			flames: false,
			accelEnabled: false,
			decay: 0.9,
			swirliness: 0.29,
			flameSize: 5,
			turbulence: 0.35
		};
		this.accel = { x: 0, y: 0 };
		this.menuOpen = false;
		this._wrapRenderer();
		this._buildUI();
		this._setupAccelerometer();
	}

	_wrapRenderer() {
		const self = this;
		const r = this.renderer;

		const originalResize = r.resize.bind(r);
		r.resize = function () {
			const result = originalResize.apply(r, arguments);
			self.fluid = r.fluid;
			self._wrapFluid();
			return result;
		};
		this._wrapFluid();

		const originalDraw = r.draw.bind(r);
		r.draw = function () {
			if (self.settings.flames) self.drawFlames();
			else originalDraw();
		};
	}

	_wrapFluid() {
		const self = this;
		const f = this.fluid;
		const originalStep = f.step.bind(f);
		f.step = function () {
			if (self.settings.swirliness && (self.settings.accelEnabled || self.settings.flames))
				self.fluid.swirl(self.settings.swirliness);
			self.applyForces();
			originalStep();
		};
	}

	applyForces() {
		const f = this.fluid;
		if (!f) return;
		f.viscosity = this.settings.viscosity;
		f.fade = this.settings.decay;
		f.splatRadius = this.settings.flameSize;
		if (this.settings.flames && this.settings.turbulence > 0) {
			const t = (typeof performance !== "undefined" ? performance.now() : Date.now()) * 0.001;
			const amp = this.settings.turbulence * 0.04;
			const W = f.W, H = f.H;
			for (let y = 0, i = 0; y < H; y++) {
				for (let x = 0; x < W; x++, i++) {
					f.u[i] += Math.sin(x * 0.17 + t * 1.3) * Math.cos(y * 0.13 - t * 0.9) * amp;
					f.v[i] += Math.sin(x * 0.11 - t * 0.7 + y * 0.15) * Math.cos(y * 0.09 + t * 1.1) * amp;
				}
			}
		}
		const ax = this.settings.accelEnabled ? this.accel.x : 0;
		const ay = this.settings.accelEnabled ? this.accel.y : 0;
		if (!this.settings.accelEnabled) return;
		const gmag = Math.hypot(ax, ay);
		let dx, dy;
		if (this.settings.flames) {
			// Flame rises opposite gravity.
			if (gmag < 1e-3) { dx = 0; dy = -1; }
			else { dx = -ax / gmag; dy = -ay / gmag; }
		} else {
			// Smoke falls with gravity.
			if (gmag < 1e-3) { dx = 0; dy = 1; }
			else { dx = ax / gmag; dy = ay / gmag; }
		}
		const b = this.settings.buoyancy;
		const fx = this.settings.flames ? 0 : this.settings.force * ax * this.settings.accelScale;
		const fy = this.settings.flames ? 0 : this.settings.force * ay * this.settings.accelScale;
		const bx = dx * b;
		const by = dy * b;
		for (let i = 0; i < f.u.length; i++) {
			f.u[i] += fx + bx;
			f.v[i] += fy + by;
		}
	}

	drawFlames() {
		const r = this.renderer;
		const f = r.fluid;
		if (!f || !r.imageData) return;
		const W = f.W * DYE, H = f.H * DYE;
		const [rr, gg, bb] = f.dye;
		const px = r.imageData.data;
		const lumArr = r.lumBuffer;
		for (let i = 0; i < W * H; i++) lumArr[i] = rr[i] + gg[i] + bb[i];
		for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
			const i = y * W + x;
			const val = Math.min(1, Math.max(0, lumArr[i]));
			let R = 0, G = 0, B = 0;
			if (val < 0.15) {
				const k = val / 0.15;
				R = 20 * k;
				G = 26 * k;
				B = 40 * k;
			} else if (val < 0.25) {
				const k = (val - 0.15) / 0.1;
				R = 20 + 235 * k;
				G = 26 * (1 - k);
				B = 40 * (1 - k);
			} else if (val < 0.5) {
				R = 255;
				G = (val - 0.25) * 4 * 255;
			} else if (val < 0.75) {
				R = 255;
				G = 255;
				B = (val - 0.5) * 4 * 255;
			} else {
				R = 255;
				G = 255;
				B = 255;
			}
			const slope = (x > 0 ? lumArr[i - 1] : 0) - (x < W - 1 ? lumArr[i + 1] : 0)
				+ (y > 0 ? lumArr[i - W] : 0) - (y < H - 1 ? lumArr[i + W] : 0);
			const light = Math.max(0.6, Math.min(1.4, 1 + slope * 0.25));
			px[i * 4] = Math.min(255, R * light) | 0;
			px[i * 4 + 1] = Math.min(255, G * light) | 0;
			px[i * 4 + 2] = Math.min(255, B * light) | 0;
			px[i * 4 + 3] = 255;
		}
		r.ctx.putImageData(r.imageData, 0, 0);
		if (typeof window !== "undefined" && window.__fluidGlow) {
			const ctx = r.ctx;
			ctx.globalCompositeOperation = "lighter";
			ctx.globalAlpha = 0.15;
			ctx.drawImage(r.canvas, 0, 0);
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = "source-over";
		}
	}

	reset() {
		const f = this.fluid;
		if (!f) return;
		for (let n = 0; n < f.dye.length; n++) f.dye[n].fill(0);
		f.u.fill(0);
		f.v.fill(0);
	}

	_buildUI() {
		const self = this;

		// Hamburger button (touch friendly, bottom right)
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "fluid-menu-btn";
		btn.setAttribute("aria-label", "Open settings");
		btn.innerHTML = "&#9776;";
		document.body.appendChild(btn);
		this.menuButton = btn;

		// Overlay
		const overlay = document.createElement("div");
		overlay.className = "fluid-overlay";
		document.body.appendChild(overlay);
		this.overlay = overlay;

		// Card
		const card = document.createElement("div");
		card.className = "fluid-card";
		overlay.appendChild(card);

		const header = document.createElement("div");
		header.className = "fluid-header";
		const title = document.createElement("h2");
		title.className = "fluid-title";
		title.textContent = "Settings";
		const closeBtn = document.createElement("button");
		closeBtn.type = "button";
		closeBtn.className = "fluid-close";
		closeBtn.innerHTML = "&times;";
		header.appendChild(title);
		header.appendChild(closeBtn);
		card.appendChild(header);

		const makeRange = (label, key, min, max, step) => {
			const wrap = document.createElement("div");
			wrap.className = "fluid-range-wrap";
			const lab = document.createElement("div");
			lab.className = "fluid-range-lab";
			const name = document.createElement("span");
			name.className = "fluid-range-name";
			name.textContent = label;
			const val = document.createElement("span");
			val.className = "fluid-range-val";
			val.textContent = this.settings[key];
			lab.appendChild(name);
			lab.appendChild(val);
			const input = document.createElement("input");
			input.type = "range";
			input.className = "fluid-range";
			input.min = min;
			input.max = max;
			input.step = step;
			input.value = this.settings[key];
			input.oninput = (e) => {
				this.settings[key] = parseFloat(e.target.value);
				val.textContent = this.settings[key];
				if (key === "viscosity" && this.fluid) this.fluid.viscosity = this.settings.viscosity;
			};
			wrap.appendChild(lab);
			wrap.appendChild(input);
			card.appendChild(wrap);
		};

		const makeToggle = (label, key, onChange) => {
			const wrap = document.createElement("label");
			wrap.className = "fluid-toggle-wrap";
			const name = document.createElement("span");
			name.className = "fluid-toggle-name";
			name.textContent = label;
			const input = document.createElement("input");
			input.type = "checkbox";
			input.className = "fluid-toggle";
			input.checked = !!this.settings[key];
			input.onchange = (e) => {
				this.settings[key] = e.target.checked;
				if (onChange) onChange(e.target.checked);
			};
			wrap.appendChild(name);
			wrap.appendChild(input);
			card.appendChild(wrap);
		};

		makeToggle("Flame mode", "flames", (v) => {
			if (v) this.settings.buoyancy = this.settings.buoyancy || 0.5;
		});
		makeToggle("Glow", "glow", (v) => {
			window.__fluidGlow = v;
		});
		makeRange("Viscosity", "viscosity", 0, 1, 0.01);
		makeRange("Force", "force", 0, 5, 0.1);
		makeRange("Buoyancy", "buoyancy", 0, 2, 0.1);
		makeRange("Accel scale", "accelScale", 0, 5, 0.1);
		makeRange("Decay", "decay", 0.9, 0.999, 0.001);
		makeRange("Swirliness", "swirliness", 0, 0.5, 0.01);
		makeRange("Flame size", "flameSize", 1, 8, 0.5);
		makeRange("Turbulence", "turbulence", 0, 1, 0.01);

		// Accelerometer
		const accelWrap = document.createElement("div");
		accelWrap.className = "fluid-accel-wrap";
		this.accelButton = document.createElement("button");
		this.accelButton.type = "button";
		this.accelButton.className = "fluid-accel-btn";
		this.accelButton.textContent = "Enable accelerometer";
		accelWrap.appendChild(this.accelButton);
		card.appendChild(accelWrap);

		// Reset
		const resetBtn = document.createElement("button");
		resetBtn.type = "button";
		resetBtn.className = "fluid-reset-btn";
		resetBtn.textContent = "Reset simulation";
		resetBtn.onclick = () => this.reset();
		card.appendChild(resetBtn);

		const toggleMenu = (open) => {
			this.menuOpen = open;
			overlay.classList.toggle("open", open);
		};
		btn.onclick = () => toggleMenu(true);
		closeBtn.onclick = () => toggleMenu(false);
		overlay.addEventListener("click", (e) => {
			if (e.target === overlay) toggleMenu(false);
		});
	}

	_setupAccelerometer() {
		const self = this;
		const button = this.accelButton;
		const isApple = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
		const handler = (e) => {
			const a = (e && (e.accelerationIncludingGravity || e.acceleration));
			if (!a) return;
			// Normalize to the Android/W3C sign convention (proper acceleration).
			let sign = isApple ? -1 : 1;
			if (Math.abs(a.z || 0) > 2) sign = (a.z || 0) > 0 ? 1 : -1;
			// Store gravity in screen-plane coords: x right, y down.
			self.accel.x = -sign * (a.x || 0) / 9.81;
			self.accel.y = sign * (a.y || 0) / 9.81;
		};

		let enabled = false;
		const setEnabled = (on) => {
			if (on) {
				window.addEventListener("devicemotion", handler);
				self.settings.accelEnabled = true;
				button.textContent = "Accelerometer on";
			} else {
				window.removeEventListener("devicemotion", handler);
				self.settings.accelEnabled = false;
				self.accel.x = 0;
				self.accel.y = 0;
				button.textContent = "Enable accelerometer";
			}
			enabled = on;
			button.disabled = false;
		};

		if (typeof DeviceMotionEvent !== "undefined" &&
			typeof DeviceMotionEvent.requestPermission === "function") {
			button.onclick = async () => {
				if (enabled) {
					setEnabled(false);
					return;
				}
				try {
					const result = await DeviceMotionEvent.requestPermission();
					if (result === "granted") setEnabled(true);
					else button.textContent = "Permission denied";
				} catch (err) {
					button.textContent = "Accelerometer error";
				}
			};
		} else if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
			button.onclick = () => setEnabled(!enabled);
			setEnabled(true);
		} else {
			button.textContent = "No accelerometer";
			button.disabled = true;
		}
	}
}

const CanvasFluidAdvanced = AdvancedFluid;
const FluidAdvanced = AdvancedFluid;

if (typeof renderer !== "undefined") {
	window.advancedFluid = new AdvancedFluid(renderer);
	window.canvasFluidAdvanced = window.advancedFluid;
}