#!/usr/bin/env node
'use strict';

/**
 * Zero-dependency local server for AI의 자리.
 *   node scripts/dev-server.js            # http://localhost:4321 (demo mode without GENRANK_API_KEY)
 *   GENRANK_API_KEY=grk_... node scripts/dev-server.js   # live GenRank API
 *
 * It serves the static files and routes /api/<name> to api/<name>.js exactly
 * like Vercel's Node runtime does (same (req, res) signature).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 4321);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function sendText(res, status, text) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(text);
}

const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (_) {
    return sendText(res, 400, 'bad request');
  }

  if (pathname.startsWith('/api/')) {
    const name = pathname.slice('/api/'.length).replace(/\/+$/, '');
    if (!/^[a-z][a-z0-9-]*$/.test(name)) return sendText(res, 404, 'not found');
    const file = path.join(ROOT, 'api', `${name}.js`);
    if (!fs.existsSync(file)) return sendText(res, 404, 'not found');
    try {
      const handler = require(file);
      await handler(req, res);
    } catch (error) {
      console.error('[dev-server]', error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, code: 'INTERNAL_ERROR', error: '서버 오류' }));
      }
    }
    return;
  }

  if (pathname === '/') pathname = '/index.html';
  const file = path.normalize(path.join(ROOT, pathname));
  if (!file.startsWith(ROOT)) return sendText(res, 403, 'forbidden');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return sendText(res, 404, 'not found');

  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store'); // dev: always fresh
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, () => {
  const mode = process.env.GENRANK_API_KEY ? 'LIVE (GENRANK_API_KEY set)' : 'DEMO (GENRANK_API_KEY not set)';
  console.log(`AI의 자리 dev server: http://localhost:${PORT}  [${mode}]`);
});
