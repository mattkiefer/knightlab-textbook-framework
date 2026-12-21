/**
 * Host Downloads bind-mount status and Dev Container toggle behavior.
 *
 * Mount changes are explicitly confirmed because rebuilding the container
 * interrupts running terminals and processes.
 */
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { formatProcessError, isDockerRunning } = require('./git');
const {
  getHostBookRoot,
  isCodespaces,
  isInDevContainer,
} = require('./workspace');
const { hasDownloadsMount, setDownloadsMount } = require('./downloadsMount');

const DOWNLOADS_CONTAINER_PATH = '/home/student/Downloads';
const HOME_CONTAINER_PATH = '/home/student';

/**
 * Returns saved and active mount details for the current book.
 *
 * @param {string} bookRoot Host checkout path.
 * @returns {Promise<object>} Mount status displayed in the Books sidebar.
 */
async function getDownloadsMountStatus(bookRoot) {
  if (isCodespaces(vscode)) {
    return {
      configured: false,
      mounted: undefined,
      containerFound: false,
      error: 'Use the Codespaces Explorer to add files; host Downloads mounts are not supported.',
      available: false,
    };
  }
  try {
    const configPath = path.join(bookRoot, '.devcontainer', 'devcontainer.json');
    const devcontainer = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const configured = hasDownloadsMount(devcontainer);
    const actual = inspectDownloadsMount(bookRoot);
    return {
      configured,
      mounted: actual.mounted,
      containerFound: actual.containerFound,
      error: actual.error,
      available: true,
    };
  } catch (error) {
    return {
      configured: false,
      mounted: undefined,
      containerFound: false,
      error: error.message,
      available: true,
    };
  }
}

/**
 * Inspects Docker for a running container associated with the given checkout.
 *
 * @param {string} bookRoot Host checkout path.
 * @returns {{mounted?: boolean, containerFound: boolean, error?: string}} Active mount details.
 */
function inspectDownloadsMount(bookRoot) {
  if (isCodespaces(vscode)) {
    return { mounted: undefined, containerFound: false };
  }
  if (isInDevContainer(vscode)) {
    return {
      mounted: fs.existsSync(path.join(os.homedir(), 'Downloads')),
      containerFound: true,
    };
  }

  let containerIds;
  try {
    containerIds = execFileSync('docker', ['ps', '-q'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim().split('\n').filter(Boolean);
  } catch (error) {
    return { mounted: undefined, containerFound: false, error: formatProcessError(error) };
  }

  for (const containerId of containerIds) {
    try {
      const inspected = JSON.parse(execFileSync('docker', ['inspect', containerId], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }))[0];
      const labels = inspected.Config?.Labels || {};
      const localFolder = labels['devcontainer.local_folder'];
      const workspaceMount = (inspected.Mounts || []).find(
        (mount) => mount.Destination === HOME_CONTAINER_PATH
      );
      const matchesBook = (localFolder
        && normalizeHostPath(localFolder) === normalizeHostPath(bookRoot))
        || (workspaceMount
          && normalizeHostPath(workspaceMount.Source) === normalizeHostPath(bookRoot));
      if (!matchesBook) continue;

      return {
        mounted: (inspected.Mounts || []).some(
          (mount) => mount.Destination === DOWNLOADS_CONTAINER_PATH
        ),
        containerFound: true,
      };
    } catch (error) {
      return { mounted: undefined, containerFound: false, error: formatProcessError(error) };
    }
  }

  return { mounted: false, containerFound: false };
}

/**
 * Normalizes host paths for comparing Docker labels across platforms.
 *
 * @param {string} hostPath Host path from Docker metadata.
 * @returns {string} Resolved path with platform-specific case normalization.
 */
function normalizeHostPath(hostPath) {
  const resolved = path.resolve(hostPath).replace(/\\/g, '/');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Confirms and applies the Downloads mount setting, rebuilding when available.
 *
 * @param {() => Promise<void>} refreshTableOfContents Refresh callback after the operation.
 * @returns {Promise<void>}
 */
async function toggleDownloadsMount(refreshTableOfContents) {
  if (isCodespaces(vscode)) {
    vscode.window.showInformationMessage(
      'Host Downloads mounts are not available in Codespaces. Use the Explorer to upload files.'
    );
    return;
  }
  try {
    const bookRoot = await getHostBookRoot(vscode);
    const configPath = path.join(bookRoot, '.devcontainer', 'devcontainer.json');
    const devcontainer = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const configured = hasDownloadsMount(devcontainer);
    const actual = inspectDownloadsMount(bookRoot);
    // Distinguish an intentional toggle from a saved setting not yet applied to a running container.
    const reconcile = actual.containerFound
      && actual.mounted !== undefined
      && actual.mounted !== configured;
    const enable = reconcile ? configured : !configured;
    const action = reconcile
      ? `Rebuild to ${enable ? 'mount' : 'unmount'} Downloads`
      : enable ? 'Mount Downloads' : 'Unmount Downloads';
    const confirmation = await vscode.window.showWarningMessage(
      `${action}? ${enable ? 'Programs in the container will be able to read and modify files in your host Downloads folder. ' : ''}The Dev Container will restart, stopping running terminals and processes. Files in Downloads will remain on your computer.`,
      { modal: true },
      'Continue'
    );
    if (confirmation !== 'Continue') return;

    if (!reconcile) {
      setDownloadsMount(devcontainer, enable);
      fs.writeFileSync(configPath, `${JSON.stringify(devcontainer, null, 2)}\n`, 'utf8');
    }

    if (isInDevContainer(vscode)) {
      await vscode.commands.executeCommand('remote-containers.rebuildContainer');
    } else if (isDockerRunning()) {
      await vscode.commands.executeCommand('remote-containers.reopenInContainer');
    } else {
      vscode.window.showWarningMessage(
        `Downloads access is ${enable ? 'configured' : 'removed'} and will take effect the next time you open this textbook in its Dev Container.`
      );
    }
    await refreshTableOfContents();
  } catch (error) {
    vscode.window.showErrorMessage(`Could not change Downloads access: ${formatProcessError(error)}`);
  }
}

module.exports = { getDownloadsMountStatus, toggleDownloadsMount };
