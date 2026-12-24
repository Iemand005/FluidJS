// Minimal loopback server for the profiling-only HTML (avoids IE file:// COM issues).
const http = require('http');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'out');
const port = Number(process.argv[2] || 0);

const server = http.createServer((req, res) => {
  const name = (req.url || '/').split('?')[0].replace(/^\/+/, '') || 'index.profile.html';
  const file = path.resolve(dir, path.basename(name));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log('PORT=' + server.address().port);
});
