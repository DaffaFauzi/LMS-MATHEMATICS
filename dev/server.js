/**
 * Server HTTP lokal untuk menguji aplikasi MathSmart di browser tanpa deploy ke Google Apps Script.
 * Menjalankan: node dev/server.js [port]
 */
const http = require('http');
const path = require('path');
const { createGasEnvironment } = require('./gas-mock');

const PORT = parseInt(process.argv[2] || '3030', 10);
const env = createGasEnvironment({ srcDir: path.join(__dirname, '..', 'src') });

// Inisialisasi database seed otomatis saat server lokal dinyalakan
if (typeof env.context.setupDatabase === 'function') {
  const res = env.call('setupDatabase');
  console.log('[Local Dev] setupDatabase:', JSON.stringify(res));
} else {
  console.log('[Local Dev] setupDatabase belum tersedia; melewati seed awal.');
}

const CLIENT_SHIM = `
<script>
(function() {
  if (window.google && window.google.script && window.google.script.run) return;
  function makeRunner(successCb, failureCb) {
    const target = {};
    return new Proxy(target, {
      get(_, prop) {
        if (prop === 'withSuccessHandler') {
          return function(fn) { return makeRunner(fn, failureCb); };
        }
        if (prop === 'withFailureHandler') {
          return function(fn) { return makeRunner(successCb, fn); };
        }
        return function(...args) {
          fetch('/_gas_rpc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fn: String(prop), args })
          })
          .then(r => r.json())
          .then(data => {
            if (data.ok) {
              if (typeof successCb === 'function') successCb(data.result);
            } else {
              const err = new Error(data.error || 'Terjadi kesalahan server');
              if (typeof failureCb === 'function') failureCb(err);
            }
          })
          .catch(err => {
            if (typeof failureCb === 'function') failureCb(err);
          });
        };
      }
    });
  }
  window.google = window.google || {};
  window.google.script = { run: makeRunner(null, null) };
})();
</script>
`;

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    try {
      // Reload file HTML/GS agar mudah diuji saat pengembangan
      const htmlOutput = env.call('doGet', { parameter: {} });
      let html = htmlOutput.getContent();
      if (html.includes('</head>')) {
        html = html.replace('</head>', CLIENT_SHIM + '\n</head>');
      } else {
        html = CLIENT_SHIM + html;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Gagal merender doGet(): ' + err.stack);
    }
    return;
  }

  if (req.method === 'POST' && req.url === '/_gas_rpc') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const result = env.call(parsed.fn, ...(parsed.args || []));
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, result }));
      } catch (err) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message || String(err) }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`MathSmart Local Dev Server berjalan di http://localhost:${PORT}`);
});
