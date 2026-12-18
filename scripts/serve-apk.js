// Serves the LockNest APKs from dist/ so a phone can download and install them.
// Usage: npm run apk:serve   then open http://<this PC's IP>:8000 on the phone.
const fs = require('fs');
const http = require('http');
const path = require('path');

const PORT = Number(process.env.PORT || 8000);
const DIST = path.join(__dirname, '..', 'dist');
const FILES = {
  '/LockNest.apk': 'LockNest.apk',
  '/LockNest-64bit.apk': 'LockNest-64bit.apk',
  '/LockNest-32bit.apk': 'LockNest-32bit.apk',
};

const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Install LockNest</title>
<body style="font-family:system-ui,sans-serif;background:#07111d;color:#eef3fa;padding:24px;max-width:560px;margin:auto;line-height:1.5">
<h1 style="margin:0 0 6px">Install LockNest</h1><p style="color:#9fb0c8;margin-top:0">Android app · version 1.0.6</p>
<a href="/LockNest.apk" style="display:block;text-align:center;background:#3b82f6;color:#fff;padding:16px;border-radius:14px;text-decoration:none;font-weight:800;margin:14px 0">Download LockNest (36 MB)</a>
<p style="color:#9fb0c8;font-size:14px;margin-top:0">One file for every Android phone.</p>
<p style="color:#9fb0c8;font-size:13px">Short of data? Smaller files: <a href="/LockNest-64bit.apk" style="color:#7cc5ff">64-bit phones (18.8 MB)</a> · <a href="/LockNest-32bit.apk" style="color:#7cc5ff">32-bit phones (17.6 MB)</a></p>
<h3>After downloading</h3><ol>
<li>Open the file and tap <b>Install</b>. If Android asks, allow installs from your browser.</li>
<li>Open LockNest, create a passcode and allow the camera.</li>
<li>On the Dashboard tap <b>Turn on app blocking</b> → Installed apps → LockNest → switch on.
If the switch is greyed out, tap <b>Allow restricted settings</b> in LockNest first.</li></ol></body></html>`;

http
  .createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    if (url === '/') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
      res.end(page);
      return;
    }
    const name = FILES[url];
    const file = name && path.join(DIST, name);
    if (!file || !fs.existsSync(file)) {
      res.writeHead(404, {'Content-Type': 'text/plain'});
      res.end('Not found');
      return;
    }
    const stat = fs.statSync(file);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, '0.0.0.0', () => console.log(`Serving LockNest APKs on port ${PORT}`));
