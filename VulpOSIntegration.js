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
	if (!galaxy) return;
	// payload.active === true means this desktop/wallpaper is the visible one
	if (payload && typeof payload.active === 'boolean') {
		galaxy._awaitingVisibility = false;
		galaxy._hiddenByDesktop = !payload.active;
		galaxy._syncPause();
	}
});