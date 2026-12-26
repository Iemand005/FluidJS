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

wallpaperAPI.on('mousemove', (p) => {
	this.mx = p.x / innerWidth - .5; this.my = p.y / innerHeight - .5;
	if (p.buttons) {
		if (this.lastTrailX === null || Math.hypot(p.x - this.lastTrailX, p.y - this.lastTrailY) > 18) {
			this.spawnClickStar(p.x, p.y);
			this.lastTrailX = p.x; this.lastTrailY = p.y;
		}
	} else { this.lastTrailX = null; this.lastTrailY = null; }
});