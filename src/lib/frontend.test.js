// The server sends helmet's Content-Security-Policy, which blocks inline
// <script> blocks. A page with one loads but silently does nothing (this once
// left apply.html stuck on "Loading programmes…"). Keep scripts in js/*.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../../frontend');
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
  test(`${file} has no inline <script> block`, () => {
    const html = fs.readFileSync(path.join(dir, file), 'utf8');
    const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter(([, attrs, body]) => !/\bsrc=/.test(attrs) && body.trim());
    assert.equal(inline.length, 0, 'move inline JavaScript to an external file under frontend/js/');
  });
}

test('public page: every element id the script touches exists, and no cash/receipt wording', () => {
  const html = fs.readFileSync(path.join(dir, 'apply.html'), 'utf8');
  const js = fs.readFileSync(path.join(dir, 'js/apply.js'), 'utf8');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const used = [...js.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);
  const missing = [...new Set(used)].filter((i) => !ids.has(i));
  assert.deepEqual(missing, []);
  assert.ok(/does not accept cash/i.test(html));
  assert.ok(!/official GTMI receipt\b(?!\.)/.test(html.replace('you do not need an official GTMI receipt', '')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'content/stories.json'), 'utf8')), []);
});
