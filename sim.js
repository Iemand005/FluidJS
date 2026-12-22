
const W = 10                        // boxes across
const H = 5                         // boxes down
const ink = new Array(W * H).fill(0)  // all boxes empty
const next = new Array(W * H).fill(0)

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
	for (let i = 0; i < ink.length; i++) for (let x = 0; x < W; x++) {
		const me = y * W + x;
		const cell = ink[me];
		const nextX = x - windX;
		const nextY = y - windY;
		if (nextX < 0 || nextX > W || nextY < 0 || nextY > H) return next[me] = 0;
		const nextMe = nextY * W + nextX;
		if (!nextMe) return;
		next[me] = cell;
	}
}

ink[23] = 1

let line = ''
for (let y = 0; y < H; y++) {
	for (let x = 0; x < W; x++) {
		const i = y * W + x
		line += ink[i] > 0 ? '#' : '.'
	}
	line += '\n'
}
console.log(line)