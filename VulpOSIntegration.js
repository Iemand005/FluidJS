
Loader.onVulpOS(os => {
	const wallpaperAPI = {
		_listeners: {},
		on(type, cb) { (this._listeners[type] = this._listeners[type] || []).push(cb); },
		_emit(type, payload) { (this._listeners[type] || []).forEach((cb) => { try { cb(payload); } catch (ex) { console.error('Galaxy wallpaper event listener failed:', ex); } }); }
	};
	if (typeof LVMessenger !== 'undefined') {
		LVMessenger.receive((type, data) => {
			if (type === 'wallpaper-event' && data && data.event) wallpaperAPI._emit(data.event, data.payload);
		});
	}
	
	wallpaperAPI.on('visibility', (payload) => {
		// ODO: stop rendering invisible wallpapers
	});
	
	wallpaperAPI.on('mousemove', (e) => {
		// `con`
		// this.mx = p.x / innerWidth - .5; this.my = p.y / innerHeight - .5;
		const {x, y} = e;
		if (e.buttons) console.log("yup it moved", x, y)
		window.fluidPointerMove({clientX: x, clientY: y})
	});
	
	wallpaperAPI.on('click', (p) => {
		// `con`
		// this.mx = p.x / innerWidth - .5; this.my = p.y / innerHeight - .5;
		const {x, y} = p;
		console.log("yup it moved", x, y)
		window.fluidPointerDown({clientX: x, clientY: y})
// 		window.fluidPointerDown = onPointerDown;
// window.fluidPointerMove = onPointerMove;
// window.fluidPointerUp = onPointerUp;
	});
	
	console.log("hihi", wallpaperAPI)
});
