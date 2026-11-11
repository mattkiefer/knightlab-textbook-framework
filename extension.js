const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const bookCatalog = require('./bookCatalog');
const { getRepositoryFolderName, validateGitRepositoryUrl } = require('./bookHelpers');
const { discoverChapters } = require('./chapterUtils');
const { isLocalFileModified } = require('./contentUpdate');
const { hasDownloadsMount, setDownloadsMount } = require('./downloadsMount');

const BOOK_RUNTIME_FILE = '.knightlab-textbook.json';
const UPDATE_BASE_REF = 'refs/textbook/base';
const OPEN_TEXTBOOK_COMMAND = 'knightlabTextbookFramework.openTextbook';
const UPDATE_TEXTBOOK_COMMAND = 'knightlabTextbookFramework.updateTextbook';
const TOGGLE_DOWNLOADS_COMMAND = 'knightlabTextbookFramework.toggleDownloads';
let currentPanel;
let currentBooksView;
let extensionContext;

async function activate(context) {
  extensionContext = context;

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_TEXTBOOK_COMMAND, () => openTextbook(context)),
    vscode.commands.registerCommand(UPDATE_TEXTBOOK_COMMAND, () => updateTextbook()),
    vscode.commands.registerCommand(TOGGLE_DOWNLOADS_COMMAND, () => toggleDownloadsMount())
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('knightlabTextbook.books', {
      resolveWebviewView: (view) => {
        currentBooksView = view;
        const knightLabLogoUri = view.webview.asWebviewUri(
          vscode.Uri.joinPath(context.extensionUri, 'resources', 'icons', 'knightlab-color.png')
        );
        view.webview.options = {
          enableScripts: true,
          enableCommandUris: [OPEN_TEXTBOOK_COMMAND],
          localResourceRoots: [
            vscode.Uri.joinPath(context.extensionUri, 'resources', 'icons'),
          ],
        };
        view.webview.html = getBooksViewHtml(knightLabLogoUri);
        view.webview.onDidReceiveMessage(async (message) => {
          if (message.command === 'openChapter') {
            await openChapter(message.folder);
          } else if (message.command === 'updateTextbook') {
            await updateBookContent();
            await showTableOfContents();
          } else if (message.command === 'chooseBook') {
            await selectBook(context);
          } else if (message.command === 'toggleDownloads') {
            await toggleDownloadsMount();
          }
        });
        view.onDidDispose(() => {
          if (currentBooksView === view) currentBooksView = undefined;
        });
        void showTableOfContents();
      },
    })
  );

  let config;
  try {
    config = await readBookConfig();
  } catch (error) {
    vscode.window.showErrorMessage(`Could not read textbook.json: ${error.message}`);
    return;
  }
  if (!config || !vscode.workspace.getConfiguration('knightlab.textbook').get('autoOpen', true)) {
    return;
  }

  const root = getWorkspaceRootUri();
  if (root && await hasDevContainer(root) && !isInDevContainer() && !isCodespaces()) {
    if (isDockerRunning()) {
      await vscode.commands.executeCommand('remote-containers.reopenInContainer');
      return;
    }
    vscode.window.showWarningMessage(
      'Docker is not running. Start Docker Desktop, then reopen this textbook in its Dev Container.'
    );
  }

  await showTableOfContents();
}

function deactivate() {
  currentPanel = undefined;
  currentBooksView = undefined;
  extensionContext = undefined;
}

async function openTextbook(context) {
  let config;
  try {
    config = await readBookConfig();
  } catch (error) {
    vscode.window.showErrorMessage(`Could not read textbook.json: ${error.message}`);
    return;
  }
  if (config) {
    await vscode.commands.executeCommand('workbench.view.extension.knightlabTextbook');
    await showTableOfContents();
    return;
  }
  await selectBook(context);
}

async function showTableOfContents() {
  if (!currentBooksView) return;
  try {
    const config = await readBookConfig();
    if (!config) {
      const logoUri = currentBooksView.webview.asWebviewUri(
        vscode.Uri.joinPath(extensionContext.extensionUri, 'resources', 'icons', 'knightlab-color.png')
      );
      currentBooksView.webview.html = getBooksViewHtml(logoUri);
      return;
    }
    const hostRoot = await getHostBookRoot();
    const chapters = await discoverChapters(hostRoot);
    const downloadsStatus = await getDownloadsMountStatus(hostRoot);
    if (currentBooksView) {
      currentBooksView.webview.html = getTextbookHtml(
        chapters,
        config.title,
        downloadsStatus
      );
    }
  } catch (error) {
    vscode.window.showErrorMessage(`Could not load textbook chapters: ${error.message}`);
    if (currentBooksView) {
      const logoUri = currentBooksView.webview.asWebviewUri(
        vscode.Uri.joinPath(extensionContext.extensionUri, 'resources', 'icons', 'knightlab-color.png')
      );
      currentBooksView.webview.html = getBooksViewHtml(logoUri);
    }
  }
}

async function openChapter(folderName) {
  try {
    const hostRoot = await getHostBookRoot();
    const chapters = await discoverChapters(hostRoot);
    const chapter = chapters.find((item) => item.folder === folderName);
    if (!chapter) {
      vscode.window.showErrorMessage('That chapter folder is no longer available.');
      return;
    }

    const root = getWorkspaceRootUri();
    if (!root) throw new Error('Open a textbook folder first.');

    const lessonUri = vscode.Uri.joinPath(root, ...chapter.lesson.split('/'));
    try {
      const lesson = await vscode.workspace.fs.readFile(lessonUri);
      openLessonPanel();
      currentPanel.webview.html = getLessonHtml(
        Buffer.from(lesson).toString('utf-8'),
        chapter.title
      );
    } catch (error) {
      if (!isFileNotFound(error)) throw error;
      vscode.window.showErrorMessage(`Chapter "${chapter.title}" does not have a lesson.html file.`);
      return;
    }

  } catch (error) {
    vscode.window.showErrorMessage(`Could not open chapter: ${error.message}`);
  }
}

function openLessonPanel() {
  if (currentPanel) {
    currentPanel.reveal(vscode.ViewColumn.One);
    return;
  }
  currentPanel = vscode.window.createWebviewPanel(
    'knightlabTextbookLesson',
    'Knight Lab Lesson',
    vscode.ViewColumn.One,
    { enableScripts: true }
  );
  currentPanel.webview.onDidReceiveMessage((message) => {
    if (message.command === 'backToToc') {
      currentPanel?.dispose();
      void vscode.commands.executeCommand('workbench.view.extension.knightlabTextbook');
    }
  });
  currentPanel.onDidDispose(() => {
    currentPanel = undefined;
  });
}

async function selectBook(context) {
  const selected = await vscode.window.showQuickPick(
    [
      ...bookCatalog.map((book) => ({
        label: book.title,
        description: book.description,
        detail: book.repository,
        book,
      })),
      {
        label: '$(add) Clone a textbook from a Git repository URL…',
        description: 'Paste a Git repository URL',
        isCustomRepository: true,
      },
    ],
    { placeHolder: 'Choose a textbook to open or download' }
  );
  if (!selected) return;
  if (selected.isCustomRepository) {
    await cloneBookFromRepository(context);
    return;
  }

  const booksDirectory = getBooksDirectory();
  const destination = path.join(booksDirectory, selected.book.folderName);
  if (fs.existsSync(destination)) {
    await openBookFolder(context, selected.book, destination);
    return;
  }

  try {
    fs.mkdirSync(booksDirectory, { recursive: true });
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Downloading ${selected.book.title}…`,
      },
      async () => {
        runGit(booksDirectory, [
          'clone',
          '--branch',
          selected.book.branch,
          '--single-branch',
          selected.book.repository,
          destination,
        ]);
      }
    );

    validateBookCheckout(selected.book, destination);

    await openBookFolder(context, selected.book, destination);
  } catch (error) {
    vscode.window.showErrorMessage(`Could not open ${selected.book.title}: ${formatProcessError(error)}`);
  }
}

async function cloneBookFromRepository(context) {
  const repository = await vscode.window.showInputBox({
    prompt: 'Paste the Git repository URL for the textbook',
    placeHolder: 'https://github.com/organization/textbook-content.git',
    ignoreFocusOut: true,
    validateInput: validateGitRepositoryUrl,
  });
  if (!repository) return;

  try {
    const folderName = getRepositoryFolderName(repository);
    const booksDirectory = getBooksDirectory();
    const destination = path.join(booksDirectory, folderName);
    if (fs.existsSync(destination)) {
      throw new Error(`A checkout already exists at ${destination}.`);
    }

    fs.mkdirSync(booksDirectory, { recursive: true });
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Downloading textbook…',
      },
      async () => {
        runGit(booksDirectory, [
          'clone',
          '--single-branch',
          repository.trim(),
          destination,
        ]);
      }
    );

    const config = validateBookCheckout(undefined, destination);
    const book = {
      id: config.id,
      title: config.title,
      branch: runGit(destination, ['branch', '--show-current']),
      repository: runGit(destination, ['config', '--get', 'remote.origin.url']),
      folderName,
    };
    if (!book.branch) throw new Error('The repository has no checked-out branch.');
    await openBookFolder(context, book, destination);
  } catch (error) {
    vscode.window.showErrorMessage(`Could not download textbook: ${formatProcessError(error)}`);
  }
}

function getBooksDirectory() {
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

function validateBookCheckout(book, bookPath) {
  const config = JSON.parse(fs.readFileSync(path.join(bookPath, 'textbook.json'), 'utf8'));
  if (!config.id || !config.title || (book && config.id !== book.id)) {
    throw new Error('The repository does not contain a valid textbook.json for this textbook.');
  }
  if (!fs.statSync(path.join(bookPath, 'chapters')).isDirectory()) {
    throw new Error('The textbook does not contain a chapters/ folder.');
  }
  return config;
}

async function openBookFolder(context, book, bookPath) {
  try {
    validateBookCheckout(book, bookPath);
    if (!fs.existsSync(path.join(bookPath, '.devcontainer', 'devcontainer.json'))) {
      installRuntimeFiles(context.extensionPath, bookPath);
    }
    try {
      runGit(bookPath, ['show-ref', '--verify', '--quiet', UPDATE_BASE_REF]);
    } catch (error) {
      if (error.status !== 1) throw error;
      runGit(bookPath, [
        'update-ref',
        UPDATE_BASE_REF,
        `refs/remotes/origin/${book.branch}`,
      ]);
    }
    await vscode.commands.executeCommand(
      'vscode.openFolder',
      vscode.Uri.file(bookPath),
      { forceNewWindow: true }
    );
  } catch (error) {
    vscode.window.showErrorMessage(`Could not reopen ${book.title}: ${error.message}`);
  }
}

async function getDownloadsMountStatus(bookRoot) {
  if (isCodespaces()) {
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

function inspectDownloadsMount(bookRoot) {
  if (isCodespaces()) {
    return { mounted: undefined, containerFound: false };
  }
  if (isInDevContainer()) {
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
        (mount) => mount.Destination === '/home/student'
      );
      const matchesBook = (localFolder
        && normalizeHostPath(localFolder) === normalizeHostPath(bookRoot))
        || (workspaceMount
          && normalizeHostPath(workspaceMount.Source) === normalizeHostPath(bookRoot));
      if (!matchesBook) continue;

      return {
        mounted: (inspected.Mounts || []).some(
          (mount) => mount.Destination === '/home/student/Downloads'
        ),
        containerFound: true,
      };
    } catch (error) {
      return { mounted: undefined, containerFound: false, error: formatProcessError(error) };
    }
  }

  return { mounted: false, containerFound: false };
}

function normalizeHostPath(hostPath) {
  const resolved = path.resolve(hostPath).replace(/\\/g, '/');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

async function toggleDownloadsMount() {
  if (isCodespaces()) {
    vscode.window.showInformationMessage(
      'Host Downloads mounts are not available in Codespaces. Use the Explorer to upload files.'
    );
    return;
  }
  try {
    const bookRoot = await getHostBookRoot();
    const configPath = path.join(bookRoot, '.devcontainer', 'devcontainer.json');
    const devcontainer = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const configured = hasDownloadsMount(devcontainer);
    const actual = inspectDownloadsMount(bookRoot);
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

    if (isInDevContainer()) {
      await vscode.commands.executeCommand('remote-containers.rebuildContainer');
    } else if (isDockerRunning()) {
      await vscode.commands.executeCommand('remote-containers.reopenInContainer');
    } else {
      vscode.window.showWarningMessage(
        `Downloads access is ${enable ? 'configured' : 'removed'} and will take effect the next time you open this textbook in its Dev Container.`
      );
    }
    await showTableOfContents();
  } catch (error) {
    vscode.window.showErrorMessage(`Could not change Downloads access: ${formatProcessError(error)}`);
  }
}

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

async function updateTextbook() {
  try {
    if (!(await readBookConfig())) {
      vscode.window.showWarningMessage('Open a downloaded textbook workspace before updating it.');
      return;
    }
    await updateBookContent();
  } catch (error) {
    vscode.window.showErrorMessage(`Could not read textbook.json: ${error.message}`);
  }
}

async function updateBookContent() {
  try {
    const config = await readBookConfig();
    if (!config) throw new Error('No textbook is open.');
    const root = await getHostBookRoot();
    const book = getBookForUpdate(config, root);
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Checking ${config.title} for updates…`,
      },
      async () => {
        runGit(root, [
          'fetch',
          'origin',
          `+refs/heads/${book.branch}:refs/remotes/origin/${book.branch}`,
        ]);
      }
    );

    const base = runGit(root, ['rev-parse', UPDATE_BASE_REF]);
    const remote = runGit(root, ['rev-parse', `refs/remotes/origin/${book.branch}`]);
    if (base === remote) {
      vscode.window.showInformationMessage(`${config.title} is already up to date.`);
      return;
    }

    const changed = runGit(root, [
      'diff',
      '--name-only',
      '-z',
      base,
      remote,
      '--',
      'chapters/',
    ]).split('\0').filter(Boolean);
    if (changed.length === 0) {
      runGit(root, ['update-ref', UPDATE_BASE_REF, remote]);
      vscode.window.showInformationMessage('No chapter changes were found.');
      return;
    }

    const deleted = new Set(runGit(root, [
      'diff',
      '--diff-filter=D',
      '--name-only',
      '-z',
      base,
      remote,
      '--',
      'chapters/',
    ]).split('\0').filter(Boolean));
    const updated = [];
    const preserved = [];

    for (const relativePath of changed) {
      if (deleted.has(relativePath)) continue;
      const absolutePath = resolveBookPath(root, relativePath);
      const isLesson = path.basename(relativePath) === 'lesson.html';
      const remoteContent = runGit(root, ['show', `${remote}:${relativePath}`], null);
      const localChanges = isLocalFileModified(root, base, relativePath, absolutePath);

      if (localChanges && !isLesson) {
        const savedPath = findVersionedPath(absolutePath);
        fs.mkdirSync(path.dirname(savedPath), { recursive: true });
        fs.writeFileSync(savedPath, remoteContent);
        preserved.push(path.basename(savedPath));
      } else {
        fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
        fs.writeFileSync(absolutePath, remoteContent);
        updated.push(relativePath);
      }
    }

    runGit(root, ['update-ref', UPDATE_BASE_REF, remote]);
    const messages = [];
    if (updated.length) messages.push(`Updated ${updated.length} file(s).`);
    if (preserved.length) {
      messages.push(`Your edits were preserved; new versions saved as ${preserved.join(', ')}.`);
    }
    if (deleted.size) messages.push(`${deleted.size} remotely deleted file(s) were left in place.`);
    vscode.window.showInformationMessage(messages.join(' ') || 'Textbook updated.');
  } catch (error) {
    vscode.window.showErrorMessage(`Textbook update failed: ${formatProcessError(error)}`);
  }
}

function getBookForUpdate(config, root) {
  const catalogBook = bookCatalog.find((item) => item.id === config.id);
  if (catalogBook) return catalogBook;

  let branch;
  try {
    branch = runGit(root, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'])
      .replace(/^origin\//, '');
  } catch (error) {
    if (error.status !== 1) throw error;
    branch = runGit(root, ['branch', '--show-current']);
  }
  if (!branch) throw new Error('Could not determine the textbook repository branch.');
  return { title: config.title, branch };
}

function findVersionedPath(absolutePath) {
  const extension = path.extname(absolutePath);
  const base = absolutePath.slice(0, -extension.length);
  let version = 2;
  let candidate;
  do {
    candidate = `${base}_v${version}${extension}`;
    version += 1;
  } while (fs.existsSync(candidate));
  return candidate;
}

function resolveBookPath(bookRoot, relativePath) {
  if (!relativePath.startsWith('chapters/')) {
    throw new Error(`Refusing to update a file outside chapters/: ${relativePath}`);
  }
  const absolutePath = path.resolve(bookRoot, relativePath);
  const rootPrefix = `${path.resolve(bookRoot)}${path.sep}`;
  if (!absolutePath.startsWith(rootPrefix)) {
    throw new Error(`Invalid textbook path: ${relativePath}`);
  }
  return absolutePath;
}

function runGit(cwd, args, encoding = 'utf8') {
  const result = execFileSync('git', args, {
    cwd,
    encoding,
    maxBuffer: 20 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return encoding === null ? result : result.trim();
}

function formatProcessError(error) {
  const detail = error.stderr ? error.stderr.toString().trim() : error.message;
  return detail || error.message;
}

async function readBookConfig() {
  const root = getWorkspaceRootUri();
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

async function getHostBookRoot() {
  const root = getWorkspaceRootUri();
  if (!root) throw new Error('Open a textbook folder first.');
  if (root.scheme === 'file' || vscode.env.remoteName || isCodespaces()) return root.fsPath;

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

function getWorkspaceRootUri() {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

async function hasDevContainer(root) {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, '.devcontainer', 'devcontainer.json'));
    return true;
  } catch (error) {
    if (isFileNotFound(error)) return false;
    throw error;
  }
}

function isFileNotFound(error) {
  return error.code === 'FileNotFound' || error.code === 'ENOENT';
}

function isInDevContainer() {
  return vscode.env.remoteName === 'dev-container';
}

function isCodespaces() {
  return process.env.CODESPACES === 'true' || vscode.env.remoteName === 'codespaces';
}

function isDockerRunning() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function getBooksViewHtml(knightLabLogoUri) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      padding: 1rem;
      color: var(--vscode-foreground);
      font-family: var(--vscode-font-family);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 1rem;
    }
    .knightlab-logo {
      width: 48px;
      height: 48px;
      object-fit: contain;
    }
    h2 { font-size: 1rem; margin: 0; }
    p { color: var(--vscode-descriptionForeground); }
    a {
      display: block;
      padding: 0.5rem 0.75rem;
      border-radius: 2px;
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      text-align: center;
      text-decoration: none;
    }
    a:hover { background: var(--vscode-button-hoverBackground); }
  </style>
</head>
<body>
  <div class="brand">
    <img class="knightlab-logo" src="${knightLabLogoUri}" alt="Knight Lab red diamond logo">
    <h2>Knight Lab Textbooks</h2>
  </div>
  <p>Choose a textbook to open, or return to your current textbook.</p>
  <a href="command:${OPEN_TEXTBOOK_COMMAND}">Open or choose a textbook</a>
</body>
</html>`;
}

function getTextbookHtml(chapters, title, downloadsStatus) {
  const items = chapters.map((chapter) => `
    <li data-folder="${escapeHtml(chapter.folder)}">
      <span class="chapter-title">${escapeHtml(chapter.title)}</span>
    </li>
  `).join('');
  const downloadsMessage = downloadsStatus.available === false
    ? downloadsStatus.error
    : downloadsStatus.error
    ? `Could not verify the running mount: ${downloadsStatus.error}`
    : downloadsStatus.containerFound && downloadsStatus.mounted !== downloadsStatus.configured
      ? 'The running container does not match the saved setting; rebuild required.'
      : downloadsStatus.containerFound
        ? downloadsStatus.mounted
          ? 'Downloads is mounted in the running container.'
          : 'Downloads is not mounted in the running container.'
        : downloadsStatus.configured
          ? 'Configured; it will be available when the textbook container starts.'
          : 'Not mounted.';
  const downloadsControls = downloadsStatus.available === false
    ? ''
    : `<button id="toggle-downloads">${downloadsStatus.configured ? 'Unmount Downloads' : 'Mount Downloads'}</button>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      margin: 0;
      padding: 0.75rem;
      color: var(--vscode-foreground);
      font-family: var(--vscode-font-family);
    }
    h1 { font-size: 1.1rem; margin: 0; overflow-wrap: anywhere; }
    ul { list-style: none; padding: 0; }
    li {
      border-radius: 3px;
      padding: 0.55rem 0.65rem;
      margin: 0.2rem 0;
      cursor: pointer;
    }
    li:hover { background: var(--vscode-list-hoverBackground); }
    .chapter-title { font-weight: 500; }
    .header {
      margin: 0 0 0.6rem;
    }
    .actions { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.6rem 0; }
    .downloads { border-top: 1px solid var(--vscode-panel-border); padding-top: 0.55rem; }
    .downloads p { margin: 0 0 0.4rem; font-size: 0.9em; }
    button {
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      border: 0;
      border-radius: 2px;
      padding: 0.35rem 0.55rem;
      cursor: pointer;
    }
    button:hover { background: var(--vscode-button-hoverBackground); }
    p { color: var(--vscode-descriptionForeground); }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(title)}</h1>
  </div>
  <div class="actions">
    <button id="update">Update</button>
    <button id="choose">Choose another textbook</button>
  </div>
  <div class="downloads">
    <p>${escapeHtml(downloadsMessage)}</p>
    ${downloadsControls}
  </div>
  <ul id="chapters">${items}</ul>
  ${chapters.length ? '' : '<p>No folders found inside chapters/.</p>'}
  <script>
    const vscode = acquireVsCodeApi();
    document.querySelectorAll('#chapters li').forEach((item) => {
      item.addEventListener('click', () => {
        vscode.postMessage({ command: 'openChapter', folder: item.dataset.folder });
      });
    });
    document.getElementById('update').addEventListener('click', () => {
      vscode.postMessage({ command: 'updateTextbook' });
    });
    document.getElementById('choose').addEventListener('click', () => {
      vscode.postMessage({ command: 'chooseBook' });
    });
    document.getElementById('toggle-downloads')?.addEventListener('click', () => {
      vscode.postMessage({ command: 'toggleDownloads' });
    });
  </script>
</body>
</html>`;
}

function getLessonHtml(content, title) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      max-width: 720px;
      margin: 0 auto;
      padding: 2rem 2rem 4rem;
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.55;
    }
    .back {
      display: inline-block;
      margin-bottom: 1.5rem;
      color: var(--vscode-textLink-foreground);
      cursor: pointer;
    }
    .lesson h1 { margin-top: 0; }
    .lesson pre, .lesson code {
      background: var(--vscode-textCodeBlock-background);
      border-radius: 4px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
    }
    .lesson code { padding: 0.1rem 0.35rem; }
    .lesson pre { padding: 1rem; overflow-x: auto; }
    .lesson pre code { padding: 0; }
  </style>
</head>
<body>
  <a class="back" id="back">← Back to chapters</a>
  <div class="lesson" aria-label="${escapeHtml(title)}">${content}</div>
  <script>
    const vscode = acquireVsCodeApi();
    document.getElementById('back').addEventListener('click', () => {
      vscode.postMessage({ command: 'backToToc' });
    });
  </script>
</body>
</html>`;
}

module.exports = { activate, deactivate };
