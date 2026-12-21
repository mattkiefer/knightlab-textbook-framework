/**
 * Chapter navigation and lesson-panel lifecycle.
 *
 * Selecting a chapter only opens its lesson page; students choose code files
 * themselves from the Explorer rather than having a file inferred for them.
 */
const vscode = require('vscode');
const { discoverChapters } = require('./chapterUtils');
const { getLessonHtml } = require('./webviews');
const { getHostBookRoot, getWorkspaceRootUri, isFileNotFound } = require('./workspace');

/**
 * Opens a chapter lesson in the dedicated lesson webview.
 *
 * @param {string} folderName Chapter folder selected in the Books view.
 * @param {{lessonPanel?: import('vscode').WebviewPanel}} state Shared extension UI state.
 * @returns {Promise<void>}
 */
async function openChapter(folderName, state) {
  try {
    const hostRoot = await getHostBookRoot(vscode);
    const chapters = await discoverChapters(hostRoot);
    const chapter = chapters.find((item) => item.folder === folderName);
    if (!chapter) {
      vscode.window.showErrorMessage('That chapter folder is no longer available.');
      return;
    }

    const root = getWorkspaceRootUri(vscode);
    if (!root) throw new Error('Open a textbook folder first.');

    const lessonUri = vscode.Uri.joinPath(root, ...chapter.lesson.split('/'));
    try {
      const lesson = await vscode.workspace.fs.readFile(lessonUri);
      openLessonPanel(state);
      state.lessonPanel.webview.html = getLessonHtml(
        Buffer.from(lesson).toString('utf-8'),
        chapter.title
      );
    } catch (error) {
      if (!isFileNotFound(error)) throw error;
      vscode.window.showErrorMessage(`Chapter "${chapter.title}" does not have a lesson.html file.`);
    }
  } catch (error) {
    vscode.window.showErrorMessage(`Could not open chapter: ${error.message}`);
  }
}

/**
 * Creates or reveals the lesson panel and wires its return-to-chapters action.
 *
 * @param {{lessonPanel?: import('vscode').WebviewPanel}} state Shared extension UI state.
 * @returns {void}
 */
function openLessonPanel(state) {
  if (state.lessonPanel) {
    state.lessonPanel.reveal(vscode.ViewColumn.One);
    return;
  }
  state.lessonPanel = vscode.window.createWebviewPanel(
    'knightlabTextbookLesson',
    'Knight Lab Lesson',
    vscode.ViewColumn.One,
    { enableScripts: true }
  );
  state.lessonPanel.webview.onDidReceiveMessage((message) => {
    if (message.command === 'backToToc') {
      state.lessonPanel?.dispose();
      void vscode.commands.executeCommand('workbench.view.extension.knightlabTextbook');
    }
  });
  state.lessonPanel.onDidDispose(() => {
    state.lessonPanel = undefined;
  });
}

module.exports = { openChapter };
