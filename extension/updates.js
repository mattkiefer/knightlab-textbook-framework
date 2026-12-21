/**
 * Fetches textbook chapter updates without overwriting student code edits.
 *
 * The update base is a private Git ref recording the last applied content.
 * Incoming chapter files are copied individually; modified non-lesson files
 * are preserved and receive a separate version of the updated file.
 */
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const bookCatalog = require('./bookCatalog');
const { isLocalFileModified } = require('./contentUpdate');
const { formatProcessError, runGit } = require('./git');
const {
  getHostBookRoot,
  readBookConfig,
} = require('./workspace');

const UPDATE_BASE_REF = 'refs/textbook/base';

/**
 * Runs the command-palette update flow after checking a textbook is open.
 *
 * @returns {Promise<void>}
 */
async function updateTextbook() {
  try {
    if (!(await readBookConfig(vscode))) {
      vscode.window.showWarningMessage('Open a downloaded textbook workspace before updating it.');
      return;
    }
    await updateBookContent();
  } catch (error) {
    vscode.window.showErrorMessage(`Could not read textbook.json: ${error.message}`);
  }
}

/**
 * Fetches the repository branch and applies chapter changes with edit preservation.
 *
 * @returns {Promise<void>}
 */
async function updateBookContent() {
  try {
    const config = await readBookConfig(vscode);
    if (!config) throw new Error('No textbook is open.');
    const root = await getHostBookRoot(vscode);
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

    // Restrict updates to lesson content; framework/runtime and student files stay untouched.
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

    // Deleted remote files are reported but deliberately left in place for students.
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

      // Lessons are instructional content; other modified files may contain student work.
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

    // Advance the comparison baseline only after every incoming file was written.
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

/**
 * Resolves the canonical catalog branch or determines a custom book's origin branch.
 *
 * @param {{id: string, title: string}} config Textbook metadata.
 * @param {string} root Checkout path.
 * @returns {{title: string, branch: string}} Repository title and branch.
 */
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

/**
 * Chooses the first unused versioned sibling path for preserving an update.
 *
 * @param {string} absolutePath Existing lesson content path.
 * @returns {string} Available path suffixed with _v2 or a higher number.
 */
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

/**
 * Ensures a repository-relative update path is contained within chapters/.
 *
 * @param {string} bookRoot Checkout path.
 * @param {string} relativePath Git-reported path.
 * @returns {string} Safe absolute file path.
 */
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

module.exports = { updateBookContent, updateTextbook };
