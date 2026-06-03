#!/usr/bin/env bash
# Build defense slides PDF with Marp CLI.
#
# Prerequisites: Node.js 20+, network for npx on first run
# Optional: run ../diagrams/render.sh so architecture PNGs resolve
#
# Usage:
#   ./docs/defense/build.sh
#   cd docs/defense && ./build.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ ! -f slides.md ]]; then
  echo "Error: slides.md not found in $SCRIPT_DIR"
  exit 1
fi

echo "Building presentation.pdf from slides.md"

npx @marp-team/marp-cli@latest slides.md --pdf -o presentation.pdf

echo "Done: $SCRIPT_DIR/presentation.pdf"
echo "Tip: if diagram images are missing, run ../diagrams/render.sh first;"
echo "     add --allow-local-files to the npx command if Marp blocks local PNG paths."
