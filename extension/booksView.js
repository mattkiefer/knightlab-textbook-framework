/**
 * Registers the Books webview and renders either the picker prompt or book TOC.
 *
 * This module owns only sidebar presentation and message routing. The supplied
 * actions keep book operations, updates, downloads, and lessons in their modules.
 */
const vscode = require('vscode');
const { discoverChapters } = require('./chapterUtils');
const { getDownloadsMountStatus } = require('./downloads');
const {
  getBooksViewHtml,
  getTextbookHtml,
} = require('./webviews');
const { getHostBookRoot, readBookConfig } = require('./workspace');

/**
 * Registers the sidebar provider and connects webview messages to feature actions.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @param {{booksView?: import('vscode').WebviewView}} state Shared extension UI state.
 * @param {{openChapter: Function, updateTextbook: Function, chooseBook: Function, toggleDownloads: Function}} actions Message actions.
 * @returns {void}
 */
function registerBooksView(context, state, actions) {
  const provider = {
    resolveWebviewView(view) {
      state.booksView = view;
      const logoUri = view.webview.asWebviewUri(
        vscode.Uri.joinPath(context.extensionUri, 'resources', 'icons', 'knightlab-color.png')
      );
      view.webview.options = {
        enableScripts: true,
        enableCommandUris: ['knightlabTextbookFramework.openTextbook'],
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, 'resources', 'icons'),
        ],
      };
      view.webview.html = getBooksViewHtml(logoUri);
      view.webview.onDidReceiveMessage((message) => handleBooksMessage(message, actions));
      view.onDidDispose(() => {
        if (state.booksView === view) state.booksView = undefined;
      });
      void refreshBooksView(context, state);
    },
  };
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('knightlabTextbook.books', provider)
  );
}

/**
 * Routes a message emitted by the Books sidebar to its injected action.
 *
 * @param {{command?: string, folder?: string}} message Webview message.
 * @param {{openChapter: Function, updateTextbook: Function, chooseBook: Function, toggleDownloads: Function}} actions Message actions.
 * @returns {Promise<void>|undefined} Completion for a recognized action.
 */
function handleBooksMessage(message, actions) {
  if (message.command === 'openChapter') return actions.openChapter(message.folder);
  if (message.command === 'updateTextbook') return actions.updateTextbook();
  if (message.command === 'chooseBook') return actions.chooseBook();
  if (message.command === 'toggleDownloads') return actions.toggleDownloads();
  return undefined;
}

/**
 * Refreshes the Books webview with the current textbook and chapter list.
 *
 * @param {import('vscode').ExtensionContext} context Extension activation context.
 * @param {{booksView?: import('vscode').WebviewView}} state Shared extension UI state.
 * @returns {Promise<void>}
 */
async function refreshBooksView(context, state) {
  if (!state.booksView) return;
  try {
    const config = await readBookConfig(vscode);
    if (!config) {
      const logoUri = state.booksView.webview.asWebviewUri(
        vscode.Uri.joinPath(context.extensionUri, 'resources', 'icons', 'knightlab-color.png')
      );
      state.booksView.webview.html = getBooksViewHtml(logoUri);
      return;
    }

    const hostRoot = await getHostBookRoot(vscode);
    const chapters = await discoverChapters(hostRoot);
    const downloadsStatus = await getDownloadsMountStatus(hostRoot);
    if (state.booksView) {
      state.booksView.webview.html = getTextbookHtml(chapters, config.title, downloadsStatus);
    }
  } catch (error) {
    vscode.window.showErrorMessage(`Could not load textbook chapters: ${error.message}`);
    if (state.booksView) {
      const logoUri = state.booksView.webview.asWebviewUri(
        vscode.Uri.joinPath(context.extensionUri, 'resources', 'icons', 'knightlab-color.png')
      );
      state.booksView.webview.html = getBooksViewHtml(logoUri);
    }
  }
}

module.exports = { refreshBooksView, registerBooksView };
