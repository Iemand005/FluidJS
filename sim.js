
const W = 10                        // boxes across
const H = 5                         // boxes down
let ink  = new Float32Array(W * H)
let next = new Float32Array(W * H)
const u  = new Float32Array(W * H)
const v  = new Float32Array(W * H)

const windX = 1   // right
const windY = 0   // no up or down

process.stdin.setRawMode(true)
process.stdout.write('\x1b[?1002h\x1b[?1006h')      // mouse on

process.stdin.on('data', d => {
	const s = d.toString()                            // numbers → text

	if (s === '\x03') {                               // Ctrl+C
		process.stdout.write('\x1b[?1002l\x1b[?1006l')  // mouse off
		process.exit()
	}

	if (s === ' ') {
		step()
		console.clear()
		draw()
		return
	}

	const m = s.match(/\[<(\d+);(\d+);(\d+)([Mm])/)
	if (!m) return                                    // not the mouse

	const button = Number(m[1])
	const x = Number(m[2])
	const y = Number(m[3])

	let what = 'click'
	if (button === 32) what = 'drag'
	if (m[4] === 'm') what = 'release'

	// console.log(what, x, y)
});

function step() {
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const me = y * W + x;
			const fromX = x - windX;
			const fromY = y - windY;

			if (fromX < 0 || fromX >= W || fromY < 0 || fromY >= H) {
				next[me] = 0;
			} else {
				const from = fromY * W + fromX;          // box number of "behind me"
				next[me] = ink[from];      // which array, which box?
			}
		}
	}
	;[ink, next] = [next, ink];
}

ink[23] = 1

function draw() {
	let line = ''
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const i = y * W + x
			line += ink[i] > 0 ? '#' : '.'
		}
		line += '\n'
	}
	console.log(line)
}