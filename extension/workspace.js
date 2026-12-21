/**
 * Workspace, checkout, and runtime-file helpers.
 *
 * These functions keep VS Code workspace access and the framework's checkout
 * conventions separate from user-facing commands and webview presentation.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const BOOK_RUNTIME_FILE = '.knightlab-textbook.json';

/**
 * Returns the first open workspace folder, if one exists.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @returns {import('vscode').Uri|undefined} Workspace root URI.
 */
function getWorkspaceRootUri(vscode) {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

/**
 * Reads and validates the current workspace's textbook metadata.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @returns {Promise<{id: string, title: string}|undefined>} Metadata or undefined when no textbook is open.
 */
async function readBookConfig(vscode) {
  const root = getWorkspaceRootUri(vscode);
  if (!root) return undefined;
  try {
    const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, 'textbook.json'));
    const config = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (!config.id || !config.title) {
      throw new Error('textbook.json must include an id and title.');
    }
    return config;
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
}

/**
 * Resolves the local checkout path from the workspace or framework runtime file.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @returns {Promise<string>} Local filesystem path for Git and host-file operations.
 */
async function getHostBookRoot(vscode) {
  const root = getWorkspaceRootUri(vscode);
  if (!root) throw new Error('Open a textbook folder first.');
  if (root.scheme === 'file' || vscode.env.remoteName || isCodespaces(vscode)) return root.fsPath;

  try {
    const bytes = await vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(root, BOOK_RUNTIME_FILE)
    );
    const runtimeConfig = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (!runtimeConfig.hostRoot) throw new Error('The textbook runtime file has no hostRoot.');
    return runtimeConfig.hostRoot;
  } catch (error) {
    if (isFileNotFound(error)) {
      throw new Error('This remote textbook workspace was not opened by the textbook framework. Run Open Textbook again.');
    }
    throw error;
  }
}

/**
 * Checks whether the open workspace has a Dev Container configuration.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @param {import('vscode').Uri} root Workspace root URI.
 * @returns {Promise<boolean>} True when a Dev Container config exists.
 */
async function hasDevContainer(vscode, root) {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, '.devcontainer', 'devcontainer.json'));
    return true;
  } catch (error) {
    if (isFileNotFound(error)) return false;
    throw error;
  }
}

/**
 * Resolves the configured shared directory for textbook checkouts.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @returns {string} Absolute checkout directory.
 */
function getBooksDirectory(vscode) {
  const configured = vscode.workspace
    .getConfiguration('knightlab.textbook')
    .get('booksDirectory', '')
    .trim();
  if (!configured) {
    return path.join(os.homedir(), 'Documents', 'GitHub', 'knightlab-books');
  }
  if (configured === '~') return os.homedir();
  if (configured.startsWith(`~${path.sep}`)) {
    return path.join(os.homedir(), configured.slice(2));
  }
  return path.resolve(configured);
}

/**
 * Validates a cloned textbook's metadata and required chapters directory.
 *
 * @param {{id: string}|undefined} book Expected catalog book, if applicable.
 * @param {string} bookPath Checkout path.
 * @returns {{id: string, title: string}} Validated textbook metadata.
 */
function validateBookCheckout(book, bookPath) {
  const config = JSON.parse(fs.readFileSync(path.join(bookPath, 'textbook.json'), 'utf8'));
  if (!config.id || !config.title || (book && config.id !== book.id)) {
    throw new Error('The repository does not contain a valid textbook.json for this textbook.');
  }
  const chaptersPath = path.join(bookPath, 'chapters');
  if (!fs.existsSync(chaptersPath) || !fs.statSync(chaptersPath).isDirectory()) {
    throw new Error('The textbook does not contain a chapters/ folder.');
  }
  return config;
}

/**
 * Installs the framework Dev Container files and ignores generated runtime state.
 *
 * @param {string} extensionPath Installed framework extension path.
 * @param {string} bookRoot Checkout path.
 * @returns {void}
 */
function installRuntimeFiles(extensionPath, bookRoot) {
  const target = path.join(bookRoot, '.devcontainer');
  fs.mkdirSync(target, { recursive: true });
  const resources = path.join(extensionPath, 'resources', 'container');
  fs.copyFileSync(path.join(resources, 'devcontainer.json'), path.join(target, 'devcontainer.json'));
  fs.copyFileSync(path.join(resources, 'Dockerfile'), path.join(target, 'Dockerfile'));

  const runtimeConfig = {
    version: 1,
    hostRoot: bookRoot,
  };
  fs.writeFileSync(
    path.join(bookRoot, BOOK_RUNTIME_FILE),
    `${JSON.stringify(runtimeConfig, null, 2)}\n`,
    'utf8'
  );

  const excludeFile = path.join(bookRoot, '.git', 'info', 'exclude');
  fs.appendFileSync(excludeFile, `\n/.devcontainer/\n/${BOOK_RUNTIME_FILE}\n`, 'utf8');
}

/**
 * Identifies common VS Code and Node filesystem not-found errors.
 *
 * @param {Error & {code?: string}} error Error to inspect.
 * @returns {boolean} True for a missing file or resource.
 */
function isFileNotFound(error) {
  return error.code === 'FileNotFound' || error.code === 'ENOENT';
}

/**
 * Reports whether this extension host is running inside a Dev Container.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @returns {boolean} True in a Dev Container remote.
 */
function isInDevContainer(vscode) {
  return vscode.env.remoteName === 'dev-container';
}

/**
 * Reports whether this extension host is running in GitHub Codespaces.
 *
 * @param {typeof import('vscode')} vscode VS Code API.
 * @returns {boolean} True in Codespaces.
 */
function isCodespaces(vscode) {
  return process.env.CODESPACES === 'true' || vscode.env.remoteName === 'codespaces';
}

module.exports = {
  getBooksDirectory,
  getHostBookRoot,
  getWorkspaceRootUri,
  hasDevContainer,
  installRuntimeFiles,
  isCodespaces,
  isFileNotFound,
  isInDevContainer,
  readBookConfig,
  validateBookCheckout,
};
