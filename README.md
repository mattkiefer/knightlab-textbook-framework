# Knight Lab Textbook Framework

This repository contains the reusable VS Code extension and Dev Container template. Textbook material lives in a separate content repository.

## Current book

The extension's book picker is configured in `bookCatalog.js`. It currently lists the Introduction to Data book at:

`https://github.com/mattkiefer/knightlab-textbook-content`

Its local checkout is named `knightlab-data-journalism` inside `~/Documents/GitHub/knightlab-books/`. Future books will use the same central directory (for example, `knightlab-interactive-journalism`). These are separate Git repositories, not nested inside the framework checkout. Set `knightlab.textbook.booksDirectory` to override the default location.

To add another book later, add a catalog entry and give the content repository a matching `textbook.json` `id`.

## Student flow

1. Run `install-mac.command` on macOS or `install-windows.bat` on Windows. The installer installs prerequisites, packages and installs the framework extension, and starts Docker.
2. Click the Wildcat icon in the Activity Bar and use **Open or choose a textbook**, or run **Knight Lab: Open Textbook** from the Command Palette.
3. On first use, choose a book. The extension clones it into the central books directory, uses the book's shared Dev Container configuration, and opens it. Its chapters appear in the Books sidebar.
4. Each time **Open Textbook** is used outside a textbook workspace, explicitly choose a book. If its checkout already exists in the central books directory, the extension opens it without downloading it again.
5. Select a chapter in the Books sidebar to open its lesson and starter file. Use **Update** there to fetch updates from that book repository's `main` branch.
6. The Books sidebar can mount or unmount the student's host Downloads folder at `/home/student/Downloads`. This access is opt-in and changing it rebuilds/reopens the Dev Container, stopping its running processes.

The Downloads bind mount resolves the host home directory using VS Code's `HOME` and `USERPROFILE` variables. Programs in the container can read and modify files in Downloads while the mount is enabled. The framework does not mount other host home folders.

The content repository's checked-in `.devcontainer/` configuration uses the same Dockerfile for desktop VS Code and GitHub Codespaces. The framework extension prefers the workspace extension host when remote, so Git and file operations run in the Linux container when the extension is installed there. The custom sidebar still needs to be distributed to Codespaces separately. Codespaces uses its own file browser instead of the local Downloads mount.

The installers download the latest framework source from this repository's `main` branch and package the extension locally. Node.js is used only for that packaging step.

Chapter folders can have optional numeric prefixes, including decimals (for example `1.2-data`). The first `.py`, `.R`, or `.js` file in a chapter folder is opened as its starter file. A `lesson.html` file provides the lesson page.

## Developing

Run `npm test` to test chapter discovery and sorting. To test the extension in VS Code, open this folder and use the standard Extension Development Host workflow.
