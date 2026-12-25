// Advanced layer on top of CanvasFluid.js.
// Load this file after CanvasFluid.js.

class AdvancedFluid {
	constructor(renderer) {
		this.renderer = renderer;
		this.fluid = renderer.fluid;
		this.settings = {
			force: 0.5,
			viscosity: 0,
			buoyancy: 0.15,
			accelScale: 0.3,
			glow: (typeof window !== "undefined" && !!window.__fluidGlow),
			flames: false,
			accelEnabled: false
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
			self.applyForces();
			originalStep();
		};
	}

	applyForces() {
		const f = this.fluid;
		if (!f) return;
		f.viscosity = this.settings.viscosity;
		const ax = this.settings.accelEnabled ? this.accel.x : 0;
		const ay = this.settings.accelEnabled ? this.accel.y : 0;
		const fx = this.settings.force * ax * this.settings.accelScale;
		const fy = this.settings.force * ay * this.settings.accelScale;
		const buoyancy = this.settings.flames
			? -this.settings.buoyancy * 0.5
			: this.settings.buoyancy * 0.5;
		for (let i = 0; i < f.u.length; i++) {
			f.u[i] += fx;
			f.v[i] += fy + buoyancy;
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
			if (val < 0.25) {
				R = val * 4 * 255;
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
		btn.setAttribute("aria-label", "Open settings");
		btn.style.position = "fixed";
		btn.style.right = "16px";
		btn.style.bottom = "16px";
		btn.style.zIndex = "1100";
		btn.style.width = "52px";
		btn.style.height = "52px";
		btn.style.borderRadius = "50%";
		btn.style.border = "none";
		btn.style.background = "rgba(0,0,0,0.7)";
		btn.style.color = "#fff";
		btn.style.fontSize = "22px";
		btn.style.lineHeight = "1";
		btn.style.cursor = "pointer";
		btn.style.touchAction = "manipulation";
		btn.style.display = "flex";
		btn.style.alignItems = "center";
		btn.style.justifyContent = "center";
		btn.innerHTML = "&#9776;";
		document.body.appendChild(btn);
		this.menuButton = btn;

		// Overlay
		const overlay = document.createElement("div");
		overlay.style.position = "fixed";
		overlay.style.inset = "0";
		overlay.style.zIndex = "1090";
		overlay.style.background = "rgba(0,0,0,0.45)";
		overlay.style.backdropFilter = "blur(2px)";
		overlay.style.display = "none";
		overlay.style.alignItems = "center";
		overlay.style.justifyContent = "center";
		overlay.style.padding = "16px";
		overlay.style.touchAction = "manipulation";
		document.body.appendChild(overlay);
		this.overlay = overlay;

		// Card
		const card = document.createElement("div");
		card.style.background = "rgba(20,20,20,0.92)";
		card.style.color = "#fff";
		card.style.borderRadius = "14px";
		card.style.padding = "20px";
		card.style.width = "min(92vw, 420px)";
		card.style.maxHeight = "85vh";
		card.style.overflow = "auto";
		card.style.fontFamily = "system-ui, sans-serif";
		card.style.boxShadow = "0 10px 40px rgba(0,0,0,0.5)";
		overlay.appendChild(card);

		const header = document.createElement("div");
		header.style.display = "flex";
		header.style.justifyContent = "space-between";
		header.style.alignItems = "center";
		header.style.marginBottom = "14px";
		const title = document.createElement("h2");
		title.textContent = "Settings";
		title.style.margin = "0";
		title.style.fontSize = "20px";
		const closeBtn = document.createElement("button");
		closeBtn.type = "button";
		closeBtn.innerHTML = "&times;";
		closeBtn.style.background = "transparent";
		closeBtn.style.border = "none";
		closeBtn.style.color = "#fff";
		closeBtn.style.fontSize = "26px";
		closeBtn.style.cursor = "pointer";
		closeBtn.style.touchAction = "manipulation";
		header.appendChild(title);
		header.appendChild(closeBtn);
		card.appendChild(header);

		const makeRange = (label, key, min, max, step) => {
			const wrap = document.createElement("div");
			wrap.style.marginBottom = "14px";
			const lab = document.createElement("div");
			lab.style.display = "flex";
			lab.style.justifyContent = "space-between";
			lab.style.marginBottom = "4px";
			const name = document.createElement("span");
			name.textContent = label;
			const val = document.createElement("span");
			val.textContent = this.settings[key];
			lab.appendChild(name);
			lab.appendChild(val);
			const input = document.createElement("input");
			input.type = "range";
			input.min = min;
			input.max = max;
			input.step = step;
			input.value = this.settings[key];
			input.style.width = "100%";
			input.style.touchAction = "manipulation";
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
			wrap.style.display = "flex";
			wrap.style.alignItems = "center";
			wrap.style.justifyContent = "space-between";
			wrap.style.marginBottom = "14px";
			wrap.style.cursor = "pointer";
			wrap.style.touchAction = "manipulation";
			const name = document.createElement("span");
			name.textContent = label;
			const input = document.createElement("input");
			input.type = "checkbox";
			input.checked = !!this.settings[key];
			input.style.width = "20px";
			input.style.height = "20px";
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

		// Accelerometer
		const accelWrap = document.createElement("div");
		accelWrap.style.marginBottom = "14px";
		this.accelButton = document.createElement("button");
		this.accelButton.type = "button";
		this.accelButton.textContent = "Enable accelerometer";
		this.accelButton.style.width = "100%";
		this.accelButton.style.padding = "10px";
		this.accelButton.style.borderRadius = "8px";
		this.accelButton.style.border = "none";
		this.accelButton.style.background = "#333";
		this.accelButton.style.color = "#fff";
		this.accelButton.style.cursor = "pointer";
		this.accelButton.style.touchAction = "manipulation";
		accelWrap.appendChild(this.accelButton);
		card.appendChild(accelWrap);

		// Reset
		const resetBtn = document.createElement("button");
		resetBtn.type = "button";
		resetBtn.textContent = "Reset simulation";
		resetBtn.style.width = "100%";
		resetBtn.style.padding = "10px";
		resetBtn.style.borderRadius = "8px";
		resetBtn.style.border = "none";
		resetBtn.style.background = "#552222";
		resetBtn.style.color = "#fff";
		resetBtn.style.cursor = "pointer";
		resetBtn.style.touchAction = "manipulation";
		resetBtn.onclick = () => this.reset();
		card.appendChild(resetBtn);

		const toggleMenu = (open) => {
			this.menuOpen = open;
			overlay.style.display = open ? "flex" : "none";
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
		const handler = (e) => {
			const a = (e && (e.accelerationIncludingGravity || e.acceleration));
			if (!a) return;
			const clamp = (v) => Math.max(-0.3, Math.min(0.3, v));
			self.accel.x = clamp((a.x || 0) / 9.81);
			self.accel.y = clamp(-(a.y || 0) / 9.81);
		};

		if (typeof DeviceMotionEvent !== "undefined" &&
			typeof DeviceMotionEvent.requestPermission === "function") {
			button.onclick = async () => {
				try {
					const result = await DeviceMotionEvent.requestPermission();
					if (result === "granted") {
						window.addEventListener("devicemotion", handler);
						self.settings.accelEnabled = true;
						button.textContent = "Accelerometer on";
					} else {
						button.textContent = "Permission denied";
					}
				} catch (err) {
					button.textContent = "Accelerometer error";
				}
			};
		} else if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
			window.addEventListener("devicemotion", handler);
			this.settings.accelEnabled = true;
			button.textContent = "Accelerometer on";
			button.disabled = true;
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
