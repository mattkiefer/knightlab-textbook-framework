/**
 * Compares a local chapter file with its last-published Git version.
 *
 * This comparison distinguishes student edits, locally deleted files, and
 * student-created files so update logic can preserve work reliably.
 */
const fs = require('fs');
const { execFileSync } = require('child_process');

/**
 * Determines whether a local path differs from its content at the update base.
 *
 * @param {string} repositoryRoot Git checkout path.
 * @param {string} baseRef Git ref identifying previously published content.
 * @param {string} relativePath Repository-relative path to inspect.
 * @param {string} absolutePath Local filesystem path for the file.
 * @returns {boolean} True if the local path contains a change that must be preserved.
 */
function isLocalFileModified(repositoryRoot, baseRef, relativePath, absolutePath) {
  const treeFiles = execFileSync(
    'git',
    ['ls-tree', '-r', '--name-only', '-z', baseRef, '--', relativePath],
    { cwd: repositoryRoot, encoding: 'utf8' }
  ).split('\0');
  const existedAtBase = treeFiles.includes(relativePath);
  const existsLocally = fs.existsSync(absolutePath);

  if (!existsLocally) return existedAtBase;
  if (!existedAtBase) return true;

  const baseContent = execFileSync(
    'git',
    ['show', `${baseRef}:${relativePath}`],
    { cwd: repositoryRoot, encoding: null, maxBuffer: 20 * 1024 * 1024 }
  );
  return !fs.readFileSync(absolutePath).equals(baseContent);
}

module.exports = { isLocalFileModified };
