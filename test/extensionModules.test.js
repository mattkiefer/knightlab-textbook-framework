const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { getTextbookHtml, getLessonHtml } = require('../extension/webviews');
const { validateBookCheckout } = require('../extension/workspace');

test('escapes dynamic webview text and renders textbook actions', () => {
  const html = getTextbookHtml(
    [{ folder: '1 <intro>', title: 'Intro & Data' }],
    'Book <title>',
    {
      available: true,
      configured: false,
      mounted: false,
      containerFound: false,
    }
  );

  assert.match(html, /Book &lt;title&gt;/);
  assert.match(html, /1 &lt;intro&gt;/);
  assert.match(html, /Intro &amp; Data/);
  assert.match(html, /id="update"/);
  assert.match(html, /id="toggle-downloads"/);
});

test('renders lesson markup and escapes the accessible lesson title', () => {
  const html = getLessonHtml('<h1>Lesson</h1>', 'Chapter "One"');

  assert.match(html, /aria-label="Chapter &quot;One&quot;"/);
  assert.match(html, /<h1>Lesson<\/h1>/);
  assert.match(html, /backToToc/);
});

test('validates textbook checkout metadata and requires chapters folder', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'knightlab-checkout-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(root, 'textbook.json'),
    JSON.stringify({ id: 'example', title: 'Example Book' })
  );
  fs.mkdirSync(path.join(root, 'chapters'));

  assert.deepEqual(validateBookCheckout(undefined, root), {
    id: 'example',
    title: 'Example Book',
  });
  assert.throws(
    () => validateBookCheckout({ id: 'different' }, root),
    /valid textbook\.json/
  );

  fs.rmSync(path.join(root, 'chapters'), { recursive: true });
  assert.throws(() => validateBookCheckout(undefined, root), /chapters\//);
});
