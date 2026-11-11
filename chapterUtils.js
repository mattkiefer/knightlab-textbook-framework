const fs = require('fs/promises');
const path = require('path');

const chapterNameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function getChapterTitle(folderName) {
  return folderName
    .replace(/^\d+(?:\.\d+)*(?=[-_\s]|$)[-_\s]*/, '')
    .replace(/[-_]/g, ' ')
    .trim() || folderName;
}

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
