import assert from 'node:assert/strict';
for (const path of ['/', '/list/example', '/s/example', '/import', '/search', '/settings', '/recovery', '/transfer', '/privacy', '/main.dart.js', '/manifest.json', '/192.png', '/512.png', '/sw.js']) {
  const r = await fetch((process.env.LOCAL_ORIGIN || 'http://localhost:8787') + path);
  assert.equal(r.status, 200, path);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  if (!path.includes('.')) assert.match(await r.text(), /flutter_bootstrap/);else assert.ok(!r.headers.get('content-type').includes('html'));
}
