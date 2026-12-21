/**
 * Book selection, cloning, checkout validation, and workspace opening.
 *
 * Catalog books and user-supplied repositories share the same checkout
 * validation and opening path, while retaining their respective branch rules.
 */
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const bookCatalog = require('./bookCatalog');
const { getRepositoryFolderName, validateGitRepositoryUrl } = require('./bookHelpers');
const { formatProcessError, runGit } = require('./git');
const {
  getBooksDirectory,
  installRuntimeFiles,
  validateBookCheckout,
} = require('./workspace');

const UPDATE_BASE_REF = 'refs/textbook/base';

/**
 * Prompts for a catalog book or a pasted repository URL, then opens its checkout.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @returns {Promise<void>}
 */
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

  const booksDirectory = getBooksDirectory(vscode);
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

/**
 * Collects a repository URL, clones its default branch, and opens a valid book.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @returns {Promise<void>}
 */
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
    const booksDirectory = getBooksDirectory(vscode);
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

/**
 * Validates checkout state, installs missing framework files, and opens the book.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @param {{id: string, title: string, branch: string}} book Book metadata.
 * @param {string} bookPath Checkout path.
 * @returns {Promise<void>}
 */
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

module.exports = { openBookFolder, selectBook };
