const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');

const root = __dirname;
const outDirName = process.argv[2] || 'docs';
const outDir = path.resolve(root, outDirName);
const indexPath = path.resolve(root, 'index.html');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function isLocalSrc(src) {
  return src && !/^([a-z]+:)?\/\//i.test(src) && !/^data:/i.test(src);
}

function copyDir(srcDir, destDir) {
  ensureDir(destDir);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) copyDir(src, dest);
    else if (entry.isFile()) fs.copyFileSync(src, dest);
  }
}

const html = read(indexPath);

// Collect local script src attributes in order.
const scriptRe = /<script\b([^>]*)>\s*<\/script>/gi;
const srcRe = /\bsrc\s*=\s*(["'])(.*?)\1/i;
const scripts = [];
let match;
while ((match = scriptRe.exec(html)) !== null) {
  const attrs = match[1] || '';
  const srcMatch = attrs.match(srcRe);
  if (!srcMatch) continue;
  const src = srcMatch[2];
  if (isLocalSrc(src)) scripts.push(src);
}

if (scripts.length === 0) {
  console.error('No local scripts found in index.html');
  process.exit(1);
}

console.log('Bundling scripts in order:');
scripts.forEach((s) => console.log(' - ' + s));

const polyfill = `// ---- IE11 polyfills ----
if (typeof Math.hypot !== 'function') {
  Math.hypot = function () {
    var sum = 0;
    var i = 0;
    for (i = 0; i < arguments.length; i++) {
      var n = Number(arguments[i]);
      if (n === Infinity || n === -Infinity) return Infinity;
      sum += n * n;
    }
    return Math.sqrt(sum);
  };
}
if (typeof Array.from !== 'function') {
  Array.from = function (arrayLike, mapFn, thisArg) {
    if (arrayLike == null) throw new TypeError('Array.from requires an array-like object');
    var list = Object(arrayLike);
    var len = Number(list.length) || 0;
    var result = new Array(len);
    var i = 0;
    for (i = 0; i < len; i++) {
      var value = list[i];
      result[i] = mapFn ? mapFn.call(thisArg, value, i) : value;
    }
    return result;
  };
}
if (typeof Float32Array === "undefined") {
  window.Float32Array = function(size) {
    var array = new Array(size);
    for (var i = 0; i < size; i++) array[i] = 0;
    return array;
  };
}
if (!window.performance) window.performance = {};
if (!window.performance.now) {
  window.performance.now = function() {
    return new Date().getTime();
  };
}
`;

const combined = scripts.map((src) => {
  const abs = path.resolve(root, src);
  if (!fs.existsSync(abs)) {
    throw new Error('Script not found: ' + src);
  }
  return '// ---- ' + src + ' ----\n' + read(abs) + '\n';
}).join('\n');

const result = babel.transformSync(combined, {
  babelrc: false,
  configFile: path.resolve(root, 'babel.config.json'),
  filename: 'bundle.js',
  sourceMaps: false,
  comments: false,
  compact: false
});

if (!result || typeof result.code !== 'string') {
  throw new Error('Babel did not return compiled code.');
}

const output = polyfill + result.code;

ensureDir(outDir);
fs.writeFileSync(path.resolve(outDir, 'app.js'), output, 'utf8');

// Build index.html: remove local scripts, keep external scripts, inject bundle.
let outHtml = html;
outHtml = outHtml.replace(/<script\b([^>]*)>\s*<\/script>\s*/gi, (full, attrs) => {
  const srcMatch = (attrs || '').match(srcRe);
  if (!srcMatch) return full;
  const src = srcMatch[2];
  if (isLocalSrc(src)) return '';
  return full;
});

const bundleTag = '\t<script src="app.js"></script>\n';
if (/<\/body>/i.test(outHtml)) {
  outHtml = outHtml.replace(/<\/body>/i, bundleTag + '</body>');
} else {
  outHtml += '\n' + bundleTag;
}

fs.writeFileSync(path.resolve(outDir, 'index.html'), outHtml, 'utf8');

// Copy WebGraphics folder as-is (already IE-compatible source, useful for reference).
const webGraphicsSrc = path.resolve(root, 'WebGraphics');
if (fs.existsSync(webGraphicsSrc)) {
  copyDir(webGraphicsSrc, path.resolve(outDir, 'WebGraphics'));
  console.log('Copied WebGraphics/');
}

console.log('Built to ' + outDir);
console.log(' - index.html');
console.log(' - app.js');
