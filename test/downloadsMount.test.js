const assert = require('node:assert/strict');
const test = require('node:test');
const {
  DOWNLOADS_MOUNT,
  hasDownloadsMount,
  setDownloadsMount,
} = require('../extension/downloadsMount');

test('adds and removes the Downloads bind mount without disturbing other mounts', () => {
  const config = {
    mounts: ['source=cache,target=/cache,type=volume'],
  };

  setDownloadsMount(config, true);
  assert.equal(hasDownloadsMount(config), true);
  assert.deepEqual(config.mounts, [
    'source=cache,target=/cache,type=volume',
    DOWNLOADS_MOUNT,
  ]);

  setDownloadsMount(config, false);
  assert.equal(hasDownloadsMount(config), false);
  assert.deepEqual(config.mounts, ['source=cache,target=/cache,type=volume']);
});

test('removes the mounts property when disabling its only mount', () => {
  const config = { mounts: [DOWNLOADS_MOUNT] };

  setDownloadsMount(config, false);

  assert.equal(Object.hasOwn(config, 'mounts'), false);
});

test('rejects a conflicting mount at the Downloads target', () => {
  const config = {
    mounts: ['source=/other/folder,target=/home/student/Downloads,type=bind'],
  };

  assert.throws(() => setDownloadsMount(config, true), /already defines a different mount/);
});
