const fs = require('fs');
const path = require('path');

const root = __dirname;
const args = process.argv.slice(2);
const unity = args.includes('--unity');
const ie = args.includes('--ie');
const noBabel = args.includes('--no-babel');
const useBabel = ie && !noBabel;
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
  // Unity/IE builds bake only the sources needed for the canvas demo.
  const scripts = (unity || ie)
    ? ['Fluid.js', 'WebGraphics/Graphics.js', 'WebGraphics/Graphics2D.js', 'CanvasFluid.js']
    : collectLocalScripts(html);

  if (scripts.length === 0) {
    console.error('No local scripts found in index.html');
    process.exit(1);
  }

  const modeLabel = ie ? 'IE build' : (useBabel ? 'Babel build' : 'ES6 build');
  console.log(modeLabel + ' - bundling scripts in order:');
  scripts.forEach((s) => console.log(' - ' + s));

  const combined = scripts.map((src) => {
    const abs = path.resolve(root, src);
    if (!fs.existsSync(abs)) {
      throw new Error('Script not found: ' + src);
    }
    return '// ---- ' + src + ' ----\n' + read(abs) + '\n';
  }).join('\n');

  let code = combined;
  if (useBabel) {
    const babel = require('@babel/core');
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
    code = result.code;
  }

  const withPolyfill = ie ? (polyfill + code) : code;

  ensureDir(outDir);

  if (unity) {
    const terser = require('terser');
    const minified = await terser.minify(withPolyfill, {
      ecma: ie ? 5 : 2020,
      compress: {
        defaults: true,
        passes: 3,
        pure_getters: true,
        toplevel: true
      },
      mangle: { toplevel: true },
      format: {
        comments: false
      }
    });
    if (minified.error) throw minified.error;
    if (typeof minified.code !== 'string') throw new Error('Terser did not return code.');

    const scriptTag = '\t<script>' + minified.code + '</script>\n';
    let outHtml = stripLocalScripts(html).replace(/<\/body>/i, scriptTag + '</body>');
    const htmlName = ie ? 'index.unity.html' : 'index.html';
    if (ie) {
      const mouseShim = "\t<script>(function(){if(navigator.pointerEnabled!==false)return;var c=document.querySelector('canvas');if(!c||!window.fluidPointerDown)return;var down=false;function e(ev){ev=ev||window.event;return {clientX:ev.clientX,clientY:ev.clientY,pointerId:'mouse'};}c.onmousedown=function(ev){down=true;window.fluidPointerDown(e(ev));};c.onmousemove=function(ev){if(!down)return;window.fluidPointerMove(e(ev));};document.onmouseup=function(ev){if(!down)return;down=false;window.fluidPointerUp(e(ev));};}());</script>\n";
      outHtml = outHtml.replace(/<\/body>/i, mouseShim + '</body>');
    }
    fs.writeFileSync(path.resolve(outDir, htmlName), outHtml, 'utf8');

    if (ie) {
      // HTA build: same inlined bundle, with HTA metadata for IE11 document mode.
      let htaHtml = outHtml;
      if (/http-equiv\s*=\s*(["'])X-UA-Compatible\1/i.test(htaHtml)) {
        htaHtml = htaHtml.replace(/<meta[^>]*http-equiv\s*=\s*(["'])X-UA-Compatible\1[^>]*>/i,
          '<meta http-equiv="x-ua-compatible" content="IE=11">');
      } else if (/<head>/i.test(htaHtml)) {
        htaHtml = htaHtml.replace(/<head>/i, '<head>\n\t<meta http-equiv="x-ua-compatible" content="IE=11">');
      }
      if (/<head>/i.test(htaHtml)) {
        htaHtml = htaHtml.replace(/<head>/i,
          '<head>\n\t<HTA:APPLICATION APPLICATIONNAME="Fluid" BORDER="thin" CAPTION="yes" SHOWINTASKBAR="yes" SINGLEINSTANCE="no" SYSMENU="yes" SCROLL="no" WINDOWSTATE="normal" />'
        );
      }
      // HTA mouse-event shim: only when navigator.pointerEnabled is explicitly false.
      // Mouse shim already injected into outHtml above; keep HTA in sync.
      fs.writeFileSync(path.resolve(outDir, 'fluids.hta'), htaHtml, 'utf8');
    }

    console.log('Built unity to ' + outDir);
    console.log(' - ' + htmlName + ' (' + Buffer.byteLength(minified.code, 'utf8') + ' bytes JS, minified+inlined)');
    if (ie) console.log(' - fluids.hta (HTA, minified+inlined)');
    return;
  }

  // Non-unity: write app.js + index.html (and copy WebGraphics for reference).
  const output = withPolyfill;
  fs.writeFileSync(path.resolve(outDir, 'app.js'), output, 'utf8');

  let outHtml = stripLocalScripts(html);
  const bundleTag = '\t<script src="app.js"></script>\n';
  if (/<\/body>/i.test(outHtml)) {
    outHtml = outHtml.replace(/<\/body>/i, bundleTag + '</body>');
  } else {
    outHtml += '\n' + bundleTag;
  }
  fs.writeFileSync(path.resolve(outDir, 'index.html'), outHtml, 'utf8');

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
