const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');

const root = __dirname;
const args = process.argv.slice(2);
const unity = args.includes('--unity');
const outDirName = (args.find((a) => !a.startsWith('--')) || 'docs');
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

function collectLocalScripts(html) {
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
  return scripts;
}

function stripLocalScripts(html) {
  const srcRe = /\bsrc\s*=\s*(["'])(.*?)\1/i;
  return html.replace(/<script\b([^>]*)>\s*<\/script>\s*/gi, (full, attrs) => {
    const srcMatch = (attrs || '').match(srcRe);
    if (!srcMatch) return full;
    const src = srcMatch[2];
    if (isLocalSrc(src)) return '';
    return full;
  });
}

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
(function() {
  var last = 0;
  var vendors = ['ms', 'moz', 'webkit', 'o'];
  for (var x = 0; x < vendors.length && !window.requestAnimationFrame; ++x) {
    window.requestAnimationFrame = window[vendors[x] + 'RequestAnimationFrame'];
    window.cancelAnimationFrame = window[vendors[x] + 'CancelAnimationFrame'] || window[vendors[x] + 'CancelRequestAnimationFrame'];
  }
  if (!window.requestAnimationFrame) {
    window.requestAnimationFrame = function(callback) {
      var curr = new Date().getTime();
      var timeToCall = Math.max(0, 16 - (curr - last));
      var id = window.setTimeout(function() { callback(curr + timeToCall); }, timeToCall);
      last = curr + timeToCall;
      return id;
    };
  }
  if (!window.cancelAnimationFrame) {
    window.cancelAnimationFrame = function(id) { clearTimeout(id); };
  }
}());
`;

async function main() {
  const html = read(indexPath);
  // Unity mode bakes only the classes needed for the canvas demo.
  const scripts = unity
    ? ['Fluid.js', 'WebGraphics/Graphics.js', 'WebGraphics/Graphics2D.js', 'CanvasFluid.js']
    : collectLocalScripts(html);

  if (scripts.length === 0) {
    console.error('No local scripts found in index.html');
    process.exit(1);
  }

  console.log((unity ? 'Unity build' : 'Build') + ' - bundling scripts in order:');
  scripts.forEach((s) => console.log(' - ' + s));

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

  ensureDir(outDir);

  if (unity) {
    const terser = require('terser');
    const minified = await terser.minify(polyfill + result.code, {
      ecma: 5,
      compress: {
        defaults: true,
        passes: 2
      },
      mangle: true,
      format: {
        comments: false
      }
    });
    if (minified.error) throw minified.error;
    if (typeof minified.code !== 'string') throw new Error('Terser did not return code.');

    const outHtml = stripLocalScripts(html).replace(/<\/body>/i, '\t<script>' + minified.code + '</script>\n</body>');
    fs.writeFileSync(path.resolve(outDir, 'index.unity.html'), outHtml, 'utf8');

    console.log('Built unity to ' + outDir);
    console.log(' - index.unity.html (' + Buffer.byteLength(minified.code, 'utf8') + ' bytes JS, minified+inlined)');
    return;
  }

  const output = polyfill + result.code;
  fs.writeFileSync(path.resolve(outDir, 'app.js'), output, 'utf8');

  let outHtml = stripLocalScripts(html);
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
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
