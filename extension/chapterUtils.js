/**
 * Chapter discovery and display-name helpers.
 *
 * A chapter is an immediate subdirectory of chapters/ and its lesson is
 * chapters/<folder>/lesson.html. Code files are intentionally not selected here.
 */
const fs = require('fs/promises');
const path = require('path');

const chapterNameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Removes optional numeric prefixes and turns separators into spaces.
 *
 * @param {string} folderName Chapter directory name.
 * @returns {string} Human-readable chapter title.
 */
function getChapterTitle(folderName) {
  return folderName
    .replace(/^\d+(?:\.\d+)*(?=[-_\s]|$)[-_\s]*/, '')
    .replace(/[-_]/g, ' ')
    .trim() || folderName;
}

/**
 * Lists immediate chapter folders in natural order without inferring code files.
 *
 * @param {string} bookRoot Textbook checkout path.
 * @returns {Promise<Array<{folder: string, title: string, lesson: string}>>} Chapter metadata.
 */
async function discoverChapters(bookRoot) {
  const chaptersRoot = path.join(bookRoot, 'chapters');
  const entries = await fs.readdir(chaptersRoot, { withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => chapterNameCollator.compare(a.name, b.name));

  return folders.map((folder) => ({
    folder: folder.name,
    title: getChapterTitle(folder.name),
    lesson: path.posix.join('chapters', folder.name, 'lesson.html'),
  }));
}

module.exports = { discoverChapters, getChapterTitle };
