#!/usr/bin/env bash
set -euo pipefail

extension_id="knight-lab.knightlab-textbook-framework"
workspace_dir="$(cd "$(dirname "$0")/.." && pwd)"
cd "$workspace_dir"
local_source=".devcontainer/knightlab-framework-extension"
temp_dir=""
code=""

for candidate in \
  "$HOME"/.vscode-server/bin/*/bin/code-server \
  "$HOME"/.vscode-server/cli/servers/*/server/bin/code-server \
  /vscode/vscode-server/bin/*/*/bin/code-server \
  /vscode/vscode-server/bin/*/bin/code-server \
  /vscode/vscode-server/cli/servers/*/server/bin/code-server \
  "$(command -v code 2>/dev/null || true)" \
  "$HOME"/.vscode-server/bin/*/bin/remote-cli/code \
  "$HOME"/.vscode-server/cli/servers/*/server/bin/remote-cli/code \
  /vscode/vscode-server/bin/*/*/bin/remote-cli/code \
  /vscode/vscode-server/bin/*/bin/remote-cli/code \
  /vscode/vscode-server/cli/servers/*/server/bin/remote-cli/code; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    code="$candidate"
    break
  fi
done

if [[ -z "$code" ]]; then
  echo "VS Code's remote CLI was not found; the textbook extension was not installed." >&2
  exit 1
fi
if [[ ! -f "$local_source/package.json" ]]; then
  echo "The staged textbook extension was not found at $workspace_dir/$local_source." >&2
  exit 1
fi

source_dir="$local_source"
source_version="$(node -p "require(require('path').resolve(process.argv[1])).version" "$source_dir/package.json")"

if "$code" --list-extensions --show-versions \
  | grep -Fxq "${extension_id}@${source_version}"; then
  exit 0
fi

temp_dir="$(mktemp -d)"
trap 'rm -rf "$temp_dir"' EXIT

(
  cd "$source_dir"
  npx --yes @vscode/vsce package --out "$temp_dir/knightlab-textbook-framework.vsix"
)
"$code" --install-extension "$temp_dir/knightlab-textbook-framework.vsix" --force
