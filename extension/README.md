# Extension modules

The VS Code extension entry point is [`index.js`](./index.js), configured as the package's `main` in the root `package.json`. Feature code is separated by responsibility so commands and UI coordination stay small and the domain behavior can be inspected independently.

## Module map

- [`README.md`](./README.md) explains the extension modules, their responsibilities, and how to check them.
- [`index.js`](./index.js) activates the extension, registers commands and the Books view, and coordinates startup.
- [`books.js`](./books.js) prompts for a textbook, clones and validates it, and opens its workspace.
- [`booksView.js`](./booksView.js) registers and refreshes the Books sidebar, routing its messages to feature actions.
- [`chapters.js`](./chapters.js) opens a selected chapter's lesson in a webview panel.
- [`chapterUtils.js`](./chapterUtils.js) discovers chapter folders and formats their display titles.
- [`webviews.js`](./webviews.js) builds the Books sidebar and lesson-panel HTML, including escaping dynamic text.
- [`bookCatalog.js`](./bookCatalog.js) defines the built-in textbook catalog and each book's repository, branch, and checkout folder.
- [`bookHelpers.js`](./bookHelpers.js) validates Git repository URLs and derives safe checkout folder names.
- [`contentUpdate.js`](./contentUpdate.js) detects local file changes relative to the last-applied Git revision.
- [`updates.js`](./updates.js) fetches textbook updates while preserving student-edited files and reporting changes.
- [`downloads.js`](./downloads.js) checks and toggles the textbook Dev Container's host Downloads mount.
- [`downloadsMount.js`](./downloadsMount.js) validates, adds, or removes the Downloads mount in Dev Container configuration.
- [`git.js`](./git.js) provides shared Git execution, process-error formatting, and Docker status helpers.
- [`workspace.js`](./workspace.js) reads textbook metadata, resolves and validates workspaces, and installs runtime files.
- [`workspaceExtension.js`](./workspaceExtension.js) stages the framework extension and its install hook into a textbook workspace.

Shared VS Code UI state is passed to the modules that need it rather than stored globally. The Books view receives actions from `index.js`, keeping its event routing independent of the implementations.

## Documentation and checks

Each source module starts with a file-level description, and each named function has JSDoc describing its purpose, parameters, and result. Comments inside functions are reserved for behavior that is not clear from the code itself.

The extension runs directly from JavaScript and has no compile or build step. Run `npm test` from the repository root to test its supporting logic and rendered webview output; `node --check extension/*.js` can check module syntax.
