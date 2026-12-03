#!/usr/bin/env node
import { performance } from 'node:perf_hooks';

const measurements = [];
async function request(url, headers, expectedStatus, expectedBytes = null, method = 'GET') {
  const started = performance.now();
  const response = await fetch(url, { method, redirect: 'error', headers,
    signal: AbortSignal.timeout(15000) });
  const headerMs = performance.now() - started;
  try {
    if (response.status !== expectedStatus) throw new Error(`Expected ${expectedStatus}, received ${response.status}`);
    if (expectedBytes !== null) {
      const reader = response.body.getReader();
      let bytes = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > expectedBytes) throw new Error('Range response exceeds expected byte count');
        }
        if (bytes !== expectedBytes) throw new Error(`Expected ${expectedBytes} bytes, received ${bytes}`);
      } finally {
        await reader.cancel();
      }
    }
    measurements.push({ method, range: headers.Range ?? null, ifRange: Boolean(headers['If-Range']),
      status: response.status, headerMs, elapsedMs: performance.now() - started });
    return response.headers;
  } finally {
    if (response.body && !response.body.locked) await response.body.cancel();
  }
}
function assert(ok, message) { if (!ok) throw new Error(message); }

try {
  const raw = process.env.VIDEO_URL ?? process.argv[2];
  if (!raw) throw new Error('Set VIDEO_URL to an authorized media asset URL, and optionally VIDEO_COOKIE');
  const url = new URL(raw);
  assert(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)),
    'Use HTTPS except for a loopback development service');
  const headers = process.env.VIDEO_COOKIE ? { Cookie: process.env.VIDEO_COOKIE } : {};
  const head = await request(url, headers, 200, null, 'HEAD');
  const size = Number(head.get('content-length'));
  assert(Number.isSafeInteger(size) && size > 0, 'HEAD must provide a positive Content-Length');
  assert(head.get('accept-ranges') === 'bytes', 'Missing Accept-Ranges: bytes');
  assert(head.get('content-type')?.startsWith('video/mp4'), 'Expected video/mp4');
  const count = Math.min(size, 1024);
  const prefix = await request(url, { ...headers, Range: `bytes=0-${count - 1}` }, 206, count);
  assert(prefix.get('content-range') === `bytes 0-${count - 1}/${size}`, 'Incorrect prefix Content-Range');
  const suffixSize = Math.min(size, 512);
  const suffix = await request(url, { ...headers, Range: `bytes=-${suffixSize}` }, 206, suffixSize);
  assert(suffix.get('content-range') === `bytes ${size - suffixSize}-${size - 1}/${size}`, 'Incorrect suffix Content-Range');
  const start = Math.floor(size / 2);
  const end = Math.min(size - 1, start + 1023);
  const mid = await request(url, { ...headers, Range: `bytes=${start}-${end}` }, 206, end - start + 1);
  assert(mid.get('content-range') === `bytes ${start}-${end}/${size}`, 'Incorrect seek Content-Range');
  const invalid = await request(url, { ...headers, Range: `bytes=${size}-` }, 416);
  assert(invalid.get('content-range') === `bytes */${size}`, 'Incorrect unsatisfiable Content-Range');
  const etag = head.get('etag');
  assert(etag && !etag.startsWith('W/'), 'A strong ETag is required for the planned fixed asset contract');
  await request(url, { ...headers, Range: `bytes=0-${count - 1}`, 'If-Range': etag }, 206, count);
  // Cancel the full response after inspecting headers; do not download the whole file.
  await request(url, { ...headers, Range: 'bytes=0-0', 'If-Range': '"not-this-asset-version"' }, 200);
  console.log(JSON.stringify({ target: `${url.origin}${url.pathname}`, size, passed: true, measurements }, null, 2));
} catch (error) {
  // Do not print the input URL or cookie: either may contain playback credentials.
  console.error(error.message);
  process.exitCode = 1;
}
