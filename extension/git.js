/**
 * Git and Docker process utilities shared by the extension's feature modules.
 * Git commands are passed as argument arrays so repository URLs and paths are
 * not interpreted by a shell.
 */
const { execFileSync } = require('child_process');

/**
 * Runs Git in a repository and returns trimmed text or raw bytes.
 *
 * @param {string} cwd Repository directory.
 * @param {string[]} args Git command arguments.
 * @param {string|null} [encoding='utf8'] Text encoding, or null for a Buffer.
 * @returns {string|Buffer} Git stdout.
 */
function runGit(cwd, args, encoding = 'utf8') {
  const result = execFileSync('git', args, {
    cwd,
    encoding,
    maxBuffer: 20 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return encoding === null ? result : result.trim();
}

/**
 * Formats stderr from a failed child process, falling back to its error message.
 *
 * @param {Error & {stderr?: Buffer|string}} error Failed process error.
 * @returns {string} Human-readable diagnostic.
 */
function formatProcessError(error) {
  const detail = error.stderr ? error.stderr.toString().trim() : error.message;
  return detail || error.message;
}

/**
 * Returns whether Docker responds to an info request within three seconds.
 *
 * @returns {boolean} True if the Docker daemon is reachable.
 */
function isDockerRunning() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

module.exports = { formatProcessError, isDockerRunning, runGit };
