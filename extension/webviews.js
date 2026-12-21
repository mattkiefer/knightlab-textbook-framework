/**
 * HTML templates for the Books sidebar and chapter lesson panel.
 *
 * Dynamic text inserted into markup is escaped before interpolation. Lesson
 * HTML is trusted repository content, matching the existing textbook format.
 */
const OPEN_TEXTBOOK_COMMAND = 'knightlabTextbookFramework.openTextbook';

/**
 * Escapes text for safe insertion into HTML attributes and text nodes.
 *
 * @param {unknown} value Value to encode.
 * @returns {string} HTML-escaped representation.
 */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

/**
 * Renders the empty-state Books view with the supplied extension logo URI.
 *
 * @param {import('vscode').Uri} knightLabLogoUri Webview-safe URI for the logo.
 * @returns {string} Complete webview HTML.
 */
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

/**
 * Renders chapter navigation, update actions, and Downloads status controls.
 *
 * @param {Array<{folder: string, title: string}>} chapters Discovered chapters.
 * @param {string} title Current textbook title.
 * @param {{available: boolean, error?: string, containerFound?: boolean, mounted?: boolean, configured?: boolean}} downloadsStatus Mount status.
 * @returns {string} Complete webview HTML.
 */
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

/**
 * Renders a lesson panel with a return link and textbook-provided lesson markup.
 *
 * @param {string} content Trusted lesson HTML from the textbook repository.
 * @param {string} title Chapter title used as the lesson region's accessible label.
 * @returns {string} Complete webview HTML.
 */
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

module.exports = { escapeHtml, getBooksViewHtml, getLessonHtml, getTextbookHtml };
