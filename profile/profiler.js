// Dedicated profiling harness for IE11. Not part of any production build.
// Appended after CanvasFluid.js in the profiling-only unity bundle.
(function () {
	"use strict";

	var now = function () {
		return (window.performance && window.performance.now)
			? window.performance.now()
			: new Date().getTime();
	};

	var stats = {};
	var stack = [];
	var enabled = true;
	var calibrationMsPerCall = 0;

	function getStat(key) {
		if (!stats[key]) {
			stats[key] = { key: key, calls: 0, total: 0, self: 0, max: 0 };
		}
		return stats[key];
	}

	function wrap(proto, name, label) {
		if (!proto || typeof proto[name] !== "function") return false;
		var original = proto[name];
		var key = label || name;
		proto[name] = function () {
			if (!enabled) return original.apply(this, arguments);
			var t0 = now();
			var frame = { key: key, child: 0 };
			stack.push(frame);
			var result;
			try {
				result = original.apply(this, arguments);
			} finally {
				var elapsed = now() - t0;
				stack.pop();
				var s = getStat(key);
				s.calls++;
				s.total += elapsed;
				s.self += Math.max(0, elapsed - frame.child);
				if (elapsed > s.max) s.max = elapsed;
				if (stack.length) stack[stack.length - 1].child += elapsed;
			}
			return result;
		};
		return true;
	}

	function wrapFunction(holder, name, label) {
		if (!holder || typeof holder[name] !== "function") return false;
		var original = holder[name];
		var key = label || name;
		holder[name] = function () {
			if (!enabled) return original.apply(this, arguments);
			var t0 = now();
			var frame = { key: key, child: 0 };
			stack.push(frame);
			var result;
			try {
				result = original.apply(this, arguments);
			} finally {
				var elapsed = now() - t0;
				stack.pop();
				var s = getStat(key);
				s.calls++;
				s.total += elapsed;
				s.self += Math.max(0, elapsed - frame.child);
				if (elapsed > s.max) s.max = elapsed;
				if (stack.length) stack[stack.length - 1].child += elapsed;
			}
			return result;
		};
		return true;
	}

	function calibrate() {
		var dummy = { fn: function () { return 1; } };
		wrap(dummy, "fn", "__calibration");
		var n = 2000;
		var t0 = now();
		for (var i = 0; i < n; i++) dummy.fn();
		var cost = (now() - t0) / n;
		delete stats.__calibration;
		calibrationMsPerCall = cost;
	}

	function instrument() {
		calibrate();

		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "makeArray", "Fluid.makeArray");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "resize", "Fluid.resize");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "get", "Fluid.get");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "sample", "Fluid.sample");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "forEach", "Fluid.forEach");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "diffuseVelocity", "Fluid.diffuseVelocity");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "calculateDivergence", "Fluid.calculateDivergence");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "jacobiStep", "Fluid.jacobiStep");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "solvePressure", "Fluid.solvePressure");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "projectVelocity", "Fluid.projectVelocity");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "step", "Fluid.step");
		wrap(typeof Fluid !== "undefined" ? Fluid.prototype : null, "maxDivergence", "Fluid.maxDivergence");

		wrap(typeof DyedFluid !== "undefined" ? DyedFluid.prototype : null, "resize", "DyedFluid.resize");
		wrap(typeof DyedFluid !== "undefined" ? DyedFluid.prototype : null, "step", "DyedFluid.step");
		wrap(typeof DyedFluid !== "undefined" ? DyedFluid.prototype : null, "swirl", "DyedFluid.swirl");
		wrap(typeof DyedFluid !== "undefined" ? DyedFluid.prototype : null, "splat", "DyedFluid.splat");
		wrap(typeof DyedFluid !== "undefined" ? DyedFluid.prototype : null, "brush", "DyedFluid.brush");
		wrap(typeof DyedFluid !== "undefined" ? DyedFluid.prototype : null, "moveDye", "DyedFluid.moveDye");

		wrap(typeof GraphicsBase !== "undefined" ? GraphicsBase.prototype : null, "resize", "GraphicsBase.resize");
		wrap(typeof GraphicsBase !== "undefined" ? GraphicsBase.prototype : null, "downloadImage", "GraphicsBase.downloadImage");
		wrap(typeof GraphicsBase !== "undefined" ? GraphicsBase.prototype : null, "getDataUrl", "GraphicsBase.getDataUrl");
		wrap(typeof GraphicsBase !== "undefined" ? GraphicsBase.prototype : null, "downloadCanvas", "GraphicsBase.downloadCanvas");
		wrap(typeof Graphics2D !== "undefined" ? Graphics2D.prototype : null, "resize", "Graphics2D.resize");

		wrap(typeof FluidRenderer !== "undefined" ? FluidRenderer.prototype : null, "resize", "FluidRenderer.resize");
		wrap(typeof FluidRenderer !== "undefined" ? FluidRenderer.prototype : null, "draw", "FluidRenderer.draw");

		if (typeof CanvasRenderingContext2D !== "undefined") {
			wrap(CanvasRenderingContext2D.prototype, "drawImage", "ctx.drawImage");
			wrap(CanvasRenderingContext2D.prototype, "putImageData", "ctx.putImageData");
			wrap(CanvasRenderingContext2D.prototype, "createImageData", "ctx.createImageData");
			wrap(CanvasRenderingContext2D.prototype, "getImageData", "ctx.getImageData");
			wrap(CanvasRenderingContext2D.prototype, "fillRect", "ctx.fillRect");
			wrap(CanvasRenderingContext2D.prototype, "clearRect", "ctx.clearRect");
		}

		wrapFunction(window, "fluidPointerDown", "window.fluidPointerDown");
		wrapFunction(window, "fluidPointerMove", "window.fluidPointerMove");
		wrapFunction(window, "fluidPointerUp", "window.fluidPointerUp");
	}

	function clearStats() {
		stats = {};
		stack.length = 0;
	}

	function percentile(values, p) {
		if (!values.length) return 0;
		var sorted = values.slice().sort(function (a, b) { return a - b; });
		var idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
		return sorted[idx];
	}

	function configureCanvas(width, height) {
		var sw = Math.max(1, width | 0);
		var sh = Math.max(1, height | 0);
		var dye = (typeof DYE !== "undefined") ? DYE : 2;
		var grid = (typeof GRID !== "undefined") ? GRID : 96;
		var short = Math.min(sw, sh);
		var w = Math.round(grid * Math.min(sw / short, 2.5));
		var h = Math.round(grid * Math.min(sh / short, 2.5));

		canvas.width = sw;
		canvas.height = sh;
		renderer.fluid = new ColorFluid(w, h);
		renderer.small.width = w * dye;
		renderer.small.height = h * dye;
		renderer.imageData = renderer.smallCtx.createImageData(w * dye, h * dye);
		return { sw: sw, sh: sh, w: w, h: h, dyeW: w * dye, dyeH: h * dye };
	}

	function run(options) {
		options = options || {};
		var frames = Math.max(1, options.frames || 90);
		var warmup = Math.max(0, options.warmup == null ? 10 : options.warmup);
		var width = options.width || 1366;
		var height = options.height || 768;
		var splatsPerFrame = options.splatsPerFrame == null ? 3 : options.splatsPerFrame;

		var queue = window.__profilerRafQueue || [];
		var renderFn = queue.length ? queue[0] : null;
		if (!renderFn) throw new Error("Profiler: render loop was not captured from requestAnimationFrame");

		instrument();
		clearStats();
		window.__profilerRender = renderFn;
		wrapFunction(window, "__profilerRender", "render(frame)");

		var size = configureCanvas(width, height);
		var dtMs = 1000 / 60;
		var base = now();
		window.lastTime = base;
		window.accumulator = 0;
		window.changed = false;

		function doFrame(i) {
			for (var s = 0; s < splatsPerFrame; s++) {
				var angle = (i * splatsPerFrame + s) * 0.13;
				var x = size.w * (0.5 + 0.35 * Math.cos(angle));
				var y = size.h * (0.5 + 0.35 * Math.sin(angle));
				var color = [0.12, 0.2, 0.3];
				renderer.fluid.splat(x, y, Math.cos(angle) * 0.6, Math.sin(angle) * 0.6, color);
			}
			window.__profilerRender(base + (i + 1) * dtMs);
			// Force paint/compositing flush without polluting instrumented stats.
			enabled = false;
			renderer.ctx.getImageData(0, 0, 1, 1);
			enabled = true;
		}

		// Warmup (untimed).
		enabled = false;
		for (var w = 0; w < warmup; w++) doFrame(w);
		enabled = true;

		// Measured frames.
		clearStats();
		var tStart = now();
		var frameWall = [];
		for (var i = 0; i < frames; i++) {
			var t0 = now();
			doFrame(warmup + i);
			frameWall.push(now() - t0);
		}
		var wallTotal = now() - tStart;

		var fnList = [];
		for (var key in stats) {
			if (!Object.prototype.hasOwnProperty.call(stats, key)) continue;
			var s = stats[key];
			var selfCorrection = s.calls * calibrationMsPerCall;
			fnList.push({
				name: key,
				calls: s.calls,
				callsPerFrame: +(s.calls / frames).toFixed(2),
				totalMs: +s.total.toFixed(3),
				selfMs: +Math.max(0, s.self - selfCorrection).toFixed(3),
				avgMs: +(s.total / Math.max(1, s.calls)).toFixed(4),
				maxMs: +s.max.toFixed(3)
			});
		}
		fnList.sort(function (a, b) { return b.totalMs - a.totalMs; });
		for (var f = 0; f < fnList.length; f++) {
			fnList[f].pctOfFrame = +((fnList[f].totalMs / wallTotal) * 100).toFixed(2);
		}

		var get = function (name) {
			return stats[name] ? +stats[name].total.toFixed(3) : 0;
		};
		var bySelf = fnList.slice().sort(function (a, b) { return b.selfMs - a.selfMs; });

		var report = {
			env: {
				ua: navigator.userAgent,
				pointerEnabled: navigator.pointerEnabled,
				docMode: document.documentMode,
				canvas: size.sw + "x" + size.sh,
				grid: size.w + "x" + size.h,
				dyeGrid: size.dyeW + "x" + size.dyeH,
				frames: frames,
				warmup: warmup,
				splatsPerFrame: splatsPerFrame,
				wrapperOverheadMsPerCall: +calibrationMsPerCall.toFixed(5)
			},
			framesSummary: {
				wallTotalMs: +wallTotal.toFixed(2),
				avgMsPerFrame: +(wallTotal / frames).toFixed(3),
				p50MsPerFrame: +percentile(frameWall, 50).toFixed(3),
				p95MsPerFrame: +percentile(frameWall, 95).toFixed(3),
				maxMsPerFrame: +percentile(frameWall, 100).toFixed(3),
				estFps: +(1000 / (wallTotal / frames)).toFixed(1),
				renderLoopMs: get("render(frame)"),
				dyedStepMs: get("DyedFluid.step"),
				fluidStepMs: get("Fluid.step"),
				drawMs: get("FluidRenderer.draw"),
				drawImageMs: get("ctx.drawImage"),
				putImageDataMs: get("ctx.putImageData"),
				javaScriptTotalMs: +fnList.reduce(function (a, b) { return a + b.totalMs; }, 0).toFixed(2)
			},
			functionsByTotal: fnList,
			topSelfTime: bySelf.slice(0, 10)
		};

		document.title = JSON.stringify(report);
		return report;
	}

	window.FluidProfiler = {
		run: run,
		instrument: instrument,
		clearStats: clearStats,
		getStats: function () { return stats; }
	};

	instrument();
}());
