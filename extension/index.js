/**
 * VS Code extension entry point and command registration.
 *
 * Feature work is delegated to the book, chapter, update, and Downloads
 * modules. This file coordinates activation and keeps shared UI state scoped
 * to one extension host.
 */
const vscode = require('vscode');
const {
  refreshBooksView,
  registerBooksView,
} = require('./booksView');
const { selectBook } = require('./books');
const { openChapter } = require('./chapters');
const { toggleDownloadsMount } = require('./downloads');
const { isDockerRunning } = require('./git');
const { updateBookContent, updateTextbook } = require('./updates');
const {
  getWorkspaceRootUri,
  hasDevContainer,
  isCodespaces,
  isInDevContainer,
  readBookConfig,
} = require('./workspace');

const OPEN_TEXTBOOK_COMMAND = 'knightlabTextbookFramework.openTextbook';
const UPDATE_TEXTBOOK_COMMAND = 'knightlabTextbookFramework.updateTextbook';
const TOGGLE_DOWNLOADS_COMMAND = 'knightlabTextbookFramework.toggleDownloads';

/**
 * Activates the extension, registers commands and the Books view, then honors autoOpen.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @returns {Promise<void>}
 */
async function activate(context) {
  const state = { booksView: undefined, lessonPanel: undefined };
  const refresh = () => refreshBooksView(context, state);
  const actions = {
    openChapter: (folderName) => openChapter(folderName, state),
    updateTextbook: async () => {
      await updateBookContent();
      await refresh();
    },
    chooseBook: () => selectBook(context),
    toggleDownloads: () => toggleDownloadsMount(refresh),
  };

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_TEXTBOOK_COMMAND, () => openTextbook(context, state)),
    vscode.commands.registerCommand(UPDATE_TEXTBOOK_COMMAND, () => updateTextbook()),
    vscode.commands.registerCommand(TOGGLE_DOWNLOADS_COMMAND, () => toggleDownloadsMount(refresh))
  );
  registerBooksView(context, state, actions);

  let config;
  try {
    config = await readBookConfig(vscode);
  } catch (error) {
    vscode.window.showErrorMessage(`Could not read textbook.json: ${error.message}`);
    return;
  }
  if (!config || !vscode.workspace.getConfiguration('knightlab.textbook').get('autoOpen', true)) {
    return;
  }

  const root = getWorkspaceRootUri(vscode);
  if (root && await hasDevContainer(vscode, root) && !isInDevContainer(vscode) && !isCodespaces(vscode)) {
    if (isDockerRunning()) {
      await vscode.commands.executeCommand('remote-containers.reopenInContainer');
      return;
    }
    vscode.window.showWarningMessage(
      'Docker is not running. Start Docker Desktop, then reopen this textbook in its Dev Container.'
    );
  }

  await vscode.commands.executeCommand('workbench.view.extension.knightlabTextbook');
  await refresh();
}

/**
 * Opens the current textbook view or prompts the user to select a book.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @param {{booksView?: import('vscode').WebviewView, lessonPanel?: import('vscode').WebviewPanel}} state Shared extension UI state.
 * @returns {Promise<void>}
 */
async function openTextbook(context, state) {
  let config;
  try {
    config = await readBookConfig(vscode);
  } catch (error) {
    vscode.window.showErrorMessage(`Could not read textbook.json: ${error.message}`);
    return;
  }
  if (config) {
    await vscode.commands.executeCommand('workbench.view.extension.knightlabTextbook');
    await refreshBooksView(context, state);
    return;
  }
  await selectBook(context);
}

module.exports = { activate };
