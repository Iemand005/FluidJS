// Advanced layer on top of CanvasFluid.js.
// Load this file after CanvasFluid.js.

class AdvancedFluid {
	constructor(renderer) {
		this.renderer = renderer;
		this.fluid = renderer.fluid;
		this.settings = {
			force: 1,
			buoyancy: 0.5,
			accelScale: 2,
			glow: (typeof window !== "undefined" && !!window.__fluidGlow),
			flames: false,
			accelEnabled: false
		};
		this.accel = { x: 0, y: 0 };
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
		const ax = this.settings.accelEnabled ? this.accel.x : 0;
		const ay = this.settings.accelEnabled ? this.accel.y : 0;
		const fx = this.settings.force * ax * this.settings.accelScale;
		const fy = this.settings.force * ay * this.settings.accelScale;
		const buoyancy = this.settings.flames ? -this.settings.buoyancy : 0;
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
		const panel = document.createElement("div");
		panel.style.position = "fixed";
		panel.style.top = "10px";
		panel.style.right = "10px";
		panel.style.zIndex = "1000";
		panel.style.padding = "10px";
		panel.style.background = "rgba(0,0,0,0.6)";
		panel.style.color = "#fff";
		panel.style.fontFamily = "sans-serif";
		panel.style.fontSize = "12px";
		panel.style.borderRadius = "6px";
		panel.style.minWidth = "180px";

		const title = document.createElement("div");
		title.textContent = "Advanced Fluid";
		title.style.fontWeight = "bold";
		title.style.marginBottom = "8px";
		panel.appendChild(title);

		const addRange = (label, key, min, max, step) => {
			const wrap = document.createElement("div");
			wrap.style.marginBottom = "6px";
			const lab = document.createElement("label");
			lab.textContent = label + ": ";
			const input = document.createElement("input");
			input.type = "range";
			input.min = min;
			input.max = max;
			input.step = step;
			input.value = this.settings[key];
			input.style.width = "100%";
			const val = document.createElement("span");
			val.textContent = this.settings[key];
			input.oninput = (e) => {
				this.settings[key] = parseFloat(e.target.value);
				val.textContent = this.settings[key];
			};
			wrap.appendChild(lab);
			wrap.appendChild(input);
			wrap.appendChild(val);
			panel.appendChild(wrap);
		};

		const addToggle = (label, key, onChange) => {
			const wrap = document.createElement("div");
			wrap.style.marginBottom = "6px";
			const input = document.createElement("input");
			input.type = "checkbox";
			input.checked = !!this.settings[key];
			const lab = document.createElement("label");
			lab.textContent = " " + label;
			input.onchange = (e) => {
				this.settings[key] = e.target.checked;
				if (onChange) onChange(e.target.checked);
			};
			wrap.appendChild(input);
			wrap.appendChild(lab);
			panel.appendChild(wrap);
		};

		addToggle("Flames", "flames", (v) => {
			if (v) this.settings.buoyancy = this.settings.buoyancy || 0.5;
		});
		addToggle("Glow", "glow", (v) => {
			window.__fluidGlow = v;
		});
		addRange("Force", "force", 0, 5, 0.1);
		addRange("Buoyancy", "buoyancy", 0, 2, 0.1);
		addRange("Accel scale", "accelScale", 0, 5, 0.1);

		const resetBtn = document.createElement("button");
		resetBtn.textContent = "Reset";
		resetBtn.style.marginTop = "6px";
		resetBtn.onclick = () => this.reset();
		panel.appendChild(resetBtn);

		this.accelButton = document.createElement("button");
		this.accelButton.style.marginTop = "6px";
		this.accelButton.style.display = "block";
		this.accelButton.textContent = "Enable accelerometer";
		panel.appendChild(this.accelButton);

		document.body.appendChild(panel);
	}

	_setupAccelerometer() {
		const self = this;
		const button = this.accelButton;
		const handler = (e) => {
			const a = (e && (e.accelerationIncludingGravity || e.acceleration));
			if (!a) return;
			self.accel.x = (a.x || 0) / 9.81;
			self.accel.y = -(a.y || 0) / 9.81;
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
