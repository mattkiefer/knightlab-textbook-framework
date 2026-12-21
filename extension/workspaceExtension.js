/**
 * Stages a local framework extension copy and install hook in a book workspace.
 *
 * This helper is used when preparing a textbook Dev Container so remote VS Code
 * can install the framework from the workspace without publishing it separately.
 */
const fs = require('fs');
const path = require('path');

const INSTALL_COMMAND = 'bash .devcontainer/install-framework-extension.sh';
const EXTENSION_SOURCE_FOLDER = 'knightlab-framework-extension';

/**
 * Copies extension resources into the book and ensures its post-attach install hook.
 *
 * @param {string} extensionPath Framework extension directory.
 * @param {string} bookRoot Textbook checkout path.
 * @returns {void}
 */
function stageWorkspaceExtension(extensionPath, bookRoot) {
  const devcontainerPath = path.join(bookRoot, '.devcontainer');
  const configPath = path.join(devcontainerPath, 'devcontainer.json');
  const devcontainer = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  fs.mkdirSync(devcontainerPath, { recursive: true });
  fs.copyFileSync(
    path.join(extensionPath, 'resources', 'container', 'install-framework-extension.sh'),
    path.join(devcontainerPath, 'install-framework-extension.sh')
  );
  fs.cpSync(
    extensionPath,
    path.join(devcontainerPath, EXTENSION_SOURCE_FOLDER),
    { recursive: true }
  );
  addInstallCommand(devcontainer);
  fs.writeFileSync(configPath, `${JSON.stringify(devcontainer, null, 2)}\n`, 'utf8');

  const excludeFile = path.join(bookRoot, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
  const excludeEntry = `/.devcontainer/${EXTENSION_SOURCE_FOLDER}/`;
  const currentExcludes = fs.existsSync(excludeFile)
    ? fs.readFileSync(excludeFile, 'utf8')
    : '';
  if (!currentExcludes.split(/\r?\n/).includes(excludeEntry)) {
    fs.appendFileSync(excludeFile, `\n${excludeEntry}\n`, 'utf8');
  }
}

/**
 * Adds the framework installation hook without duplicating an existing command.
 *
 * @param {object} devcontainer Parsed Dev Container configuration, updated in place.
 * @returns {void}
 */
function addInstallCommand(devcontainer) {
  const current = devcontainer.postAttachCommand;
  if (!current) {
    devcontainer.postAttachCommand = INSTALL_COMMAND;
  } else if (typeof current === 'string') {
    if (!current.includes(INSTALL_COMMAND)) {
      devcontainer.postAttachCommand = [current, INSTALL_COMMAND];
    }
  } else if (Array.isArray(current)) {
    if (!current.includes(INSTALL_COMMAND)) current.push(INSTALL_COMMAND);
  } else if (!current.installKnightLabFramework) {
    current.installKnightLabFramework = INSTALL_COMMAND;
  }
}

module.exports = { stageWorkspaceExtension };
