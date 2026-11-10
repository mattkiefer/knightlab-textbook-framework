const DOWNLOADS_MOUNT = 'source=${localEnv:HOME}${localEnv:USERPROFILE}/Downloads,target=/home/student/Downloads,type=bind,consistency=cached';
const DOWNLOADS_MOUNT_TARGET = 'target=/home/student/Downloads';

function hasDownloadsMount(config) {
  const mounts = getMounts(config);
  return mounts.some((mount) => mount === DOWNLOADS_MOUNT);
}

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
