/**
 * URL validation and checkout-folder helpers for user-supplied repositories.
 *
 * Validation accepts common clone URL formats while rejecting malformed URLs,
 * unsupported protocols, query/fragment URLs, and embedded HTTP passwords.
 */

/**
 * Validates a user-entered Git URL for use with Git clone.
 *
 * @param {string} value Candidate repository URL.
 * @returns {string|undefined} Validation message, or undefined when accepted.
 */
function validateGitRepositoryUrl(value) {
  const repository = value.trim();
  if (!repository) return 'Enter a Git repository URL.';

  if (/^[^/\\\s:]+:\/\/[^/\\\s]+/.test(repository)) {
    try {
      const url = new URL(repository);
      if (!['http:', 'https:', 'ssh:', 'git:'].includes(url.protocol)
        || !url.hostname
        || url.search
        || url.hash
        || ((url.protocol === 'http:' || url.protocol === 'https:') && url.password)) {
        return 'Enter an HTTP(S), SSH, or Git repository URL without query parameters or a password.';
      }
      return undefined;
    } catch {
      return 'Enter a valid Git repository URL.';
    }
  }

  if (/^[^@\s/:]+@[^:\s]+:.+/.test(repository)) return undefined;
  return 'Enter an HTTPS, SSH, Git, or SCP-style Git repository URL.';
}

/**
 * Converts the final repository path component to a safe checkout folder name.
 *
 * @param {string} repository Valid repository URL.
 * @returns {string} Sanitized local directory name.
 */
function getRepositoryFolderName(repository) {
  let repositoryPath;
  if (/^[^/\\\s:]+:\/\//.test(repository)) {
    repositoryPath = new URL(repository).pathname;
  } else {
    repositoryPath = repository.slice(repository.indexOf(':') + 1);
  }

  const name = repositoryPath.split('/').filter(Boolean).at(-1)
    ?.replace(/\.git$/i, '')
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/^[.-]+|[. -]+$/g, '');
  if (!name || name === '..') {
    throw new Error('Could not determine a local folder name from the repository URL.');
  }
  return name;
}

module.exports = { getRepositoryFolderName, validateGitRepositoryUrl };
