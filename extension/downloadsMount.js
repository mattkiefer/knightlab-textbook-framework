/**
 * Pure helpers for adding and removing the optional host Downloads mount.
 *
 * These functions validate Dev Container mount configuration without mutating
 * unrelated mounts, leaving filesystem and confirmation behavior to downloads.js.
 */
const DOWNLOADS_MOUNT = 'source=${localEnv:HOME}${localEnv:USERPROFILE}/Downloads,target=/home/student/Downloads,type=bind,consistency=cached';
const DOWNLOADS_MOUNT_TARGET = 'target=/home/student/Downloads';

/**
 * Tests whether the framework's exact Downloads mount is configured.
 *
 * @param {object} config Dev Container configuration.
 * @returns {boolean} True if the expected mount exists.
 */
function hasDownloadsMount(config) {
  const mounts = getMounts(config);
  return mounts.some((mount) => mount === DOWNLOADS_MOUNT);
}

/**
 * Adds or removes the framework mount while preserving other mount entries.
 *
 * @param {object} config Dev Container configuration, updated in place.
 * @param {boolean} enabled Whether the Downloads mount should be present.
 * @returns {void}
 * @throws {Error} If mounts are malformed or conflict at the target path.
 */
function setDownloadsMount(config, enabled) {
  const mounts = getMounts(config);
  const hasConflictingMount = mounts.some((mount) =>
    typeof mount === 'string'
    && mount.includes(DOWNLOADS_MOUNT_TARGET)
    && mount !== DOWNLOADS_MOUNT
  );
  if (enabled && hasConflictingMount) {
    throw new Error('The Dev Container already defines a different mount at /home/student/Downloads.');
  }

  const nextMounts = mounts.filter((mount) => mount !== DOWNLOADS_MOUNT);
  if (enabled) nextMounts.push(DOWNLOADS_MOUNT);

  if (nextMounts.length > 0) {
    config.mounts = nextMounts;
  } else {
    delete config.mounts;
  }
}

/**
 * Returns a validated list of configured mount strings.
 *
 * @param {object} config Dev Container configuration.
 * @returns {string[]} Mount list, or an empty list when none is configured.
 * @throws {Error} If mounts is not an array of strings.
 */
function getMounts(config) {
  if (config.mounts === undefined) return [];
  if (!Array.isArray(config.mounts) || config.mounts.some((mount) => typeof mount !== 'string')) {
    throw new Error('The Dev Container mounts setting must be an array of mount strings.');
  }
  return config.mounts;
}

module.exports = {
  DOWNLOADS_MOUNT,
  DOWNLOADS_MOUNT_TARGET,
  hasDownloadsMount,
  setDownloadsMount,
};
