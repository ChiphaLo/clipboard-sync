import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

import { createClipboardApp, renderItemHtml, uploadDisplayName } from '../public/clipboard-app.js';
import { sanitizeUploadName } from '../lib/chunked-uploads.js';

const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function setup(t, { mode = 'trusted', clips, sessions = [] } = {}) {
  const dom = new JSDOM(html, { url: 'http://localhost/' });
  const { window } = dom;
  // Closing the window clears its timers (polling, button flashes).
  t.after(() => window.close());
  let data = clips ?? { texts: [], files: [], permanent: [] };
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    if (url === '/api/clips') return jsonResponse(data);
    if (url === '/api/sessions') return jsonResponse(sessions);
    if (url.endsWith('/preview')) return new Response(new Blob(['jpg']), { status: 200 });
    return jsonResponse({ success: true });
  };
  const app = createClipboardApp({
    document: window.document,
    window,
    fetchImpl,
    initialToken: 'token',
    initialSessionMode: mode,
    confirmImpl: () => true,
    refreshIntervalMs: 60 * 60 * 1000
  });
  return { window, document: window.document, app, calls, setData: next => { data = next; } };
}

const item = (overrides) => ({ id: overrides.id, timestamp: '2026-12-01T08:00:00.000Z', ...overrides });

test('item markup escapes user content', t => {
  const markup = renderItemHtml(item({ id: 'a"b', type: 'text', content: '<img src=x onerror=alert(1)>' }));
  assert.ok(!markup.includes('<img src=x'));
  assert.ok(markup.includes('&lt;img src=x onerror=alert(1)&gt;'));
  const fileMarkup = renderItemHtml(item({ id: 'f', type: 'file', originalName: '"><script>.png', size: 10, detectedKind: 'image' }));
  assert.ok(!fileMarkup.includes('<script>'));
});

test('client file-name sanitizer matches the server', t => {
  for (const name of ['IMG_0001.JPG', 'Report Q3.pdf', '..\\a/b\u0001.txt', '...', '  spaced  ', 'x'.repeat(300)]) {
    assert.equal(uploadDisplayName(name), sanitizeUploadName(name), name);
  }
});

test('renders lists with counts and switches tabs', async t => {
  const { app, document } = setup(t, {
    clips: {
      texts: [item({ id: 't1', type: 'text', content: 'hello' })],
      files: [item({ id: 'f1', type: 'file', originalName: 'notes.txt', size: 2048 })],
      permanent: [item({ id: 'p1', type: 'text', content: 'keep' })]
    }
  });
  app.start();
  await app.loadClips();
  assert.equal(document.getElementById('tempCount').textContent, '2');
  assert.equal(document.getElementById('permanentCount').textContent, '1');
  assert.equal(document.querySelectorAll('#tempList .item').length, 2);
  assert.equal(document.getElementById('permanentList').hidden, true);

  app.selectTab('permanent');
  assert.equal(document.getElementById('listTitle').textContent, '长期项目');
  assert.equal(document.getElementById('permanentList').hidden, false);
  assert.equal(document.querySelector('input[name="saveTarget"]:checked').value, 'permanent');
});

test('trusted-only controls stay hidden for temporary sessions', async t => {
  const { app, document } = setup(t, { mode: 'temp' });
  app.start();
  await app.loadClips();
  assert.equal(document.getElementById('tabDevices').hidden, true);
  assert.equal(document.getElementById('saveTarget').hidden, true);
  assert.equal(document.getElementById('sessionBadge').textContent, '临时登录');
  app.selectTab('devices');
  assert.equal(document.getElementById('devicesList').hidden, true);
});

test('lists and revokes other devices for trusted sessions', async t => {
  const { app, document, calls } = setup(t, {
    sessions: [
      { id: 's1', mode: 'trusted', deviceName: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605.1', current: true, expiresAt: '2027-01-01T00:00:00Z', lastSeenAt: '2026-12-23T00:00:00Z' },
      { id: 's2', mode: 'temp', deviceName: 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0', current: false, expiresAt: '2026-12-23T02:00:00Z', lastSeenAt: '2026-12-23T00:00:00Z' }
    ]
  });
  app.start();
  assert.equal(document.getElementById('tabDevices').hidden, false);
  app.selectTab('devices');
  await new Promise(resolve => setTimeout(resolve, 0));
  const rows = document.querySelectorAll('#devicesList .item');
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /当前设备/);
  assert.equal(rows[0].querySelector('[data-action="revoke-session"]'), null);
  rows[1].querySelector('[data-action="revoke-session"]').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(calls.some(call => call.url === '/api/session/s2' && call.method === 'DELETE'));
});

test('keeps loaded thumbnails when the list re-renders', async t => {
  const image = item({ id: 'img', type: 'file', originalName: 'a.png', size: 10, detectedKind: 'image' });
  const { app, window, calls, setData } = setup(t, { clips: { texts: [], files: [image], permanent: [] } });
  window.IntersectionObserver = undefined;
  app.start();
  await app.loadClips();
  await app.previewManager.idle();
  setData({ texts: [item({ id: 't', type: 'text', content: 'new' })], files: [image], permanent: [] });
  await app.loadClips();
  await app.previewManager.idle();
  assert.equal(calls.filter(call => call.url.endsWith('/preview')).length, 1);
});

test('drop zone opens the file picker from the keyboard', t => {
  const { app, document, window } = setup(t);
  app.start();
  let opened = 0;
  document.getElementById('fileInput').click = () => { opened += 1; };
  document.getElementById('dropZone').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(opened, 1);
});

test('refuses a second upload while one is running', async t => {
  const { app, window } = setup(t);
  app.start();
  app.state.uploadControl = { cancelled: false };
  const started = await app.uploadFiles([new window.File(['x'], 'x.txt')]);
  assert.equal(started, false);
  assert.match(window.document.getElementById('uploadError').textContent, /正在上传/);
});
