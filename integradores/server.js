const http = require('http');
const fs = require('fs');
const path = require('path');
const apiHandler = require('./api/index');

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

// Block direct web access to private server folders/files
const BLOCKED_PREFIXES = ['/data/', '/api/', '/tests/', '/.git', '/server.js', '/package.json'];
const ALLOWED_LIB_FILES = new Set(['/lib/pseint-evaluator.js', '/lib/gestion-evaluator.js']);

function serveStatic(req, res, pathname) {
  let cleanPath = decodeURIComponent(pathname);
  if (cleanPath === '/' || cleanPath === '') cleanPath = '/index.html';

  if (cleanPath.includes('..')) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  if (cleanPath.startsWith('/lib/') && !ALLOWED_LIB_FILES.has(cleanPath)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  for (const prefix of BLOCKED_PREFIXES) {
    if (cleanPath === prefix || cleanPath.startsWith(prefix)) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }
  }

  const filePath = path.join(ROOT_DIR, cleanPath);
  if (!filePath.startsWith(ROOT_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Archivo no encontrado');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (parsedUrl.pathname.startsWith('/api/')) {
    return apiHandler(req, res);
  }
  return serveStatic(req, res, parsedUrl.pathname);
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`\n╔══════════════════════════════════════════════════════════════╗`);
    console.log(`║  C.E.N. N° 406 - Plataforma de Exámenes Integradores         ║`);
    console.log(`║  Docente: Tec. Sup. Guardia Sebastián Nicolás                ║`);
    console.log(`║  Servidor local activo en: http://localhost:${PORT}             ║`);
    console.log(`╚══════════════════════════════════════════════════════════════╝\n`);
  });
}

module.exports = server;
