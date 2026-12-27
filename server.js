#!/usr/bin/env node
'use strict';

/* QUIBO: Node.js backend for Gemini with Firebase ID-token verification. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  try {
    const raw = fs.readFileSync(envPath);
    // A .env file must be plain text. Never print its contents.
    if (raw.includes(0) || raw.subarray(0, 2).toString() === 'PK' || raw.subarray(0, 4).toString('hex') === 'd0cf11e0') {
      console.warn("WARNING: .env is a document, not a plain-text environment file. Use .env.example as a template.");
      return;
    }
    for (const line of raw.toString('utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const i = trimmed.indexOf('=');
      if (i < 1) continue;
      const key = trimmed.slice(0, i).trim();
      let value = trimmed.slice(i + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('Could not read .env:', err.message);
  }
}
loadEnv();

let firebaseAuth = null;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const admin = require('firebase-admin');
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    firebaseAuth = admin.auth();
  }
} catch (err) { console.warn('Firebase Admin auth could not initialize:', err.message); }

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
const API_BASE = (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
const HTML_FILE = path.join(__dirname, 'quibo.html');
const AUTH_FILE = path.join(__dirname, 'auth.js');
const MAX_BODY_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = Math.max(15_000, Number(process.env.GEMINI_TIMEOUT_MS || 120_000));
const allowedOrigins = new Set((process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));

function sendJson(res, status, data) {
  if (res.headersSent) return res.end();
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    if (new URL(origin).host === req.headers.host) return true; // same-origin app requests need no CORS headers
  } catch { return false; }
  if (!allowedOrigins.has(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return true;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large (maximum 1 MB).'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 })); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch { return sendJson(res, 400, { error: { status: 'BAD_URL', message: 'Invalid request URL.' } }); }

  if (req.method === 'OPTIONS') {
    if (!applyCors(req, res)) return sendJson(res, 403, { error: { status: 'ORIGIN_DENIED', message: 'This origin is not allowed.' } });
    res.writeHead(204); return res.end();
  }

  if (req.method === 'GET' && url.pathname === '/auth.js') {
    try { const js = fs.readFileSync(AUTH_FILE); res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Length': js.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); return res.end(js); }
    catch { return sendJson(res, 404, { error: { status: 'AUTH_SCRIPT_MISSING', message: 'auth.js was not found.' } }); }
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/quibo.html')) {
    try {
      const html = fs.readFileSync(HTML_FILE);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': html.length,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      });
      return res.end(html);
    } catch { return sendJson(res, 500, { error: { status: 'PAGE_MISSING', message: 'quibo.html was not found.' } }); }
  }

  if (url.pathname === '/api/health' && req.method === 'GET') {
    if (!applyCors(req, res)) return sendJson(res, 403, { error: { status: 'ORIGIN_DENIED', message: 'This origin is not allowed.' } });
    return sendJson(res, 200, { ok: true, backend: 'quibo', hasKey: Boolean(API_KEY), authEnabled: Boolean(firebaseAuth), model: MODEL });
  }

  if (url.pathname === '/api/chat' && req.method === 'POST') {
    if (!applyCors(req, res)) return sendJson(res, 403, { error: { status: 'ORIGIN_DENIED', message: 'This origin is not allowed.' } });
    if (!API_KEY) return sendJson(res, 503, { error: { status: 'NO_KEY', message: 'Server admin: set GEMINI_API_KEY in the hosting environment or .env file.' } });
    if (!firebaseAuth) return sendJson(res, 503, { error: { status: 'AUTH_NOT_CONFIGURED', message: 'Server admin: configure Firebase Admin service account before enabling chat.' } });
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearer) return sendJson(res, 401, { error: { status: 'UNAUTHENTICATED', message: 'Please sign in to use QUIBO.' } });
    try { req.user = await firebaseAuth.verifyIdToken(bearer[1]); }
    catch { return sendJson(res, 401, { error: { status: 'INVALID_TOKEN', message: 'Your session expired. Please sign in again.' } }); }

    let input;
    try { input = await readJson(req); }
    catch (err) { return sendJson(res, err.statusCode || 400, { error: { status: 'BAD_REQUEST', message: err.message } }); }

    if (!input || !Array.isArray(input.contents) || input.contents.length === 0) {
      return sendJson(res, 400, { error: { status: 'BAD_REQUEST', message: 'contents must be a non-empty array.' } });
    }
    const payload = { contents: input.contents };
    if (input.generationConfig && typeof input.generationConfig === 'object') payload.generationConfig = input.generationConfig;
    if (input.systemInstruction && typeof input.systemInstruction === 'object') payload.systemInstruction = input.systemInstruction;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    req.on('aborted', () => controller.abort());
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });

    try {
      const upstream = await fetch(
        `${API_BASE}/v1beta/models/${encodeURIComponent(MODEL)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(API_KEY)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: controller.signal }
      );

      if (!upstream.ok) {
        const text = await upstream.text();
        let parsed;
        try { parsed = JSON.parse(text); } catch { parsed = null; }
        const message = parsed?.error?.message || `Gemini API returned HTTP ${upstream.status}.`;
        return sendJson(res, upstream.status, { error: { status: parsed?.error?.status || 'GEMINI_ERROR', message } });
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff'
      });
      if (!upstream.body) return res.end();
      for await (const chunk of upstream.body) {
        if (res.destroyed) break;
        if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve));
      }
      if (!res.destroyed) res.end();
    } catch (err) {
      if (!res.headersSent) {
        const timedOut = err.name === 'AbortError';
        sendJson(res, timedOut ? 504 : 502, { error: { status: timedOut ? 'TIMEOUT' : 'UPSTREAM', message: timedOut ? 'Gemini request timed out. Please try again.' : 'Could not connect to Gemini. Please try again.' } });
      } else if (!res.destroyed) res.end();
    } finally {
      clearTimeout(timeout);
    }
    return;
  }

  return sendJson(res, 404, { error: { status: 'NOT_FOUND', message: 'Route not found.' } });
});

server.listen(PORT, HOST, () => {
  console.log(`QUIBO server listening on ${HOST}:${PORT}`);
  console.log(`Gemini API key: ${API_KEY ? 'configured' : 'NOT configured'}`);
  console.log(`Gemini model: ${MODEL}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

module.exports = { server };
