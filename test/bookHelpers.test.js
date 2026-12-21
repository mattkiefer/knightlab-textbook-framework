const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getRepositoryFolderName,
  validateGitRepositoryUrl,
} = require('../extension/bookHelpers');

test('accepts common HTTPS, SSH, Git, and SCP-style repository URLs', () => {
  for (const repository of [
    'https://github.com/example/my-book.git',
    'ssh://git@github.com/example/my-book.git',
    'git://github.com/example/my-book.git',
    'git@github.com:example/my-book.git',
  ]) {
    assert.equal(validateGitRepositoryUrl(repository), undefined);
  }
});

test('rejects invalid URLs and URLs containing HTTPS passwords', () => {
  assert.match(validateGitRepositoryUrl(''), /Enter a Git repository URL/);
  assert.match(validateGitRepositoryUrl('/tmp/book'), /HTTPS, SSH, Git/);
  assert.match(
    validateGitRepositoryUrl('https://user:secret@example.com/book.git'),
    /without query parameters or a password/
  );
});

test('derives a safe checkout folder name from the repository path', () => {
  assert.equal(getRepositoryFolderName('https://github.com/example/my-book.git'), 'my-book');
  assert.equal(getRepositoryFolderName('git@github.com:example/my-book.git'), 'my-book');
  assert.equal(getRepositoryFolderName('https://github.com/example/my%20book.git'), 'my-20book');
});
