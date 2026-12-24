// Builds an IE11-transpiled, profiling-only unity HTML in profile/out/.
// Production builds (build/, docs/) are never touched.
const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const docModeArg = args.find((a) => /^--docmode=/i.test(a));
const docMode = docModeArg ? docModeArg.split('=')[1] : '11';
const outDir = path.resolve(__dirname, 'out');
const outFile = path.resolve(outDir, 'index.profile.html');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

// Reuse the exact polyfill block from build.js so the profiling build matches IE output.
const buildSrc = read(path.resolve(root, 'build.js'));
const polyMatch = buildSrc.match(/const polyfill = `([\s\S]*?)`;\n/);
if (!polyMatch) {
  throw new Error('Could not extract polyfill from build.js');
}

// Capture the rAF render callback instead of auto-running it; profiling drives frames.
const rafHook = `// ---- profiler rAF hook ----
window.__profilerRafQueue = [];
window.requestAnimationFrame = function (cb) {
  window.__profilerRafQueue.push(cb);
  return window.__profilerRafQueue.length;
};
window.cancelAnimationFrame = function () {};
`;

const sources = [
  'Fluid.js',
  'WebGraphics/Graphics.js',
  'WebGraphics/Graphics2D.js',
  'CanvasFluid.js',
  'profile/profiler.js'
];

const combined = sources.map((src) => {
  const abs = path.resolve(root, src);
  if (!fs.existsSync(abs)) throw new Error('Missing source: ' + src);
  return '// ---- ' + src + ' ----\n' + read(abs) + '\n';
}).join('\n');

const result = babel.transformSync(combined, {
  babelrc: false,
  configFile: path.resolve(root, 'babel.config.json'),
  filename: 'profile-bundle.js',
  sourceMaps: false,
  comments: false,
  compact: false
});

if (!result || typeof result.code !== 'string') {
  throw new Error('Babel did not return compiled code.');
}

const bundle = rafHook + polyMatch[1] + '\n' + result.code;
// Avoid accidental </script> termination inside the inline bundle.
const safeBundle = bundle.replace(/<\/script/gi, '<\\/script');

let html = read(path.resolve(root, 'index.html'));
const srcRe = /\bsrc\s*=\s*(["'])(.*?)\1/i;
const isLocal = (s) => s && !/^([a-z]+:)?\/\//i.test(s) && !/^data:/i.test(s);
html = html.replace(/<script\b([^>]*)>\s*<\/script>\s*/gi, (full, attrs) => {
  const m = (attrs || '').match(srcRe);
  if (m && isLocal(m[2])) return '';
  return full;
});
html = html.replace(/<meta[^>]*http-equiv\s*=\s*(["'])X-UA-Compatible\1[^>]*>/i,
  '<meta http-equiv="X-UA-Compatible" content="IE=' + docMode + '">');
if (!/http-equiv\s*=\s*(["'])X-UA-Compatible\1/i.test(html)) {
  html = html.replace(/<head>/i, '<head>\n\t<meta http-equiv="X-UA-Compatible" content="IE=' + docMode + '">');
}
html = html.replace(/<\/body>/i, '\t<script>' + safeBundle + '</script>\n</body>');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, html, 'utf8');
console.log('Profiling IE build: ' + outFile + ' (' + Buffer.byteLength(safeBundle, 'utf8') + ' bytes JS, IE=' + docMode + ')');
