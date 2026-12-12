const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path');
const { createApp, mdToHtml } = require('../app');

let server, base;
test.before(() => new Promise((r) => {
  const app = createApp(path.join(os.tmpdir(), `docshare-${Date.now()}.db`));
  server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); });
}));
test.after(() => server.close());

const call = async (token, method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const login = async (email) => (await call('', 'POST', '/api/login', { email })).body.token;

test('sharing: owner/shared distinction, permissions, and sanitization', async () => {
  const alice = await login('alice@example.com'), bob = await login('bob@example.com'), carol = await login('carol@example.com');
  const { body: doc } = await call(alice, 'POST', '/api/docs', { title: 'Plan' });
  await call(alice, 'PUT', `/api/docs/${doc.id}`, { content: '<p><strong>hi</strong><script>alert(1)</script></p>' });

  assert.strictEqual((await call(bob, 'GET', `/api/docs/${doc.id}`)).status, 404, 'unshared doc is hidden');
  await call(alice, 'POST', `/api/docs/${doc.id}/share`, { email: 'bob@example.com', role: 'view' });

  const list = (await call(bob, 'GET', '/api/docs')).body;
  assert.strictEqual(list.shared.length, 1); assert.strictEqual(list.owned.length, 0);

  const read = (await call(bob, 'GET', `/api/docs/${doc.id}`)).body;
  assert.strictEqual(read.content, '<p><strong>hi</strong></p>', 'script stripped, formatting kept');
  assert.strictEqual((await call(bob, 'PUT', `/api/docs/${doc.id}`, { title: 'x' })).status, 403, 'view-only cannot edit');

  await call(alice, 'POST', `/api/docs/${doc.id}/share`, { email: 'bob@example.com', role: 'edit' });
  assert.strictEqual((await call(bob, 'PUT', `/api/docs/${doc.id}`, { title: 'Plan v2' })).status, 200);
  assert.strictEqual((await call(carol, 'DELETE', `/api/docs/${doc.id}`)).status, 404);
  assert.strictEqual((await call(bob, 'DELETE', `/api/docs/${doc.id}`)).status, 403, 'only owner deletes');
});

test('markdown import converts structure', () => {
  assert.strictEqual(mdToHtml('# T\n- a\n- b', true), '<h1>T</h1><ul><li>a</li><li>b</li></ul>');
});
