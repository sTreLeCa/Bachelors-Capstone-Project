#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v mmdc >/dev/null 2>&1; then
  echo "Error: mmdc (Mermaid CLI) is not installed or not in PATH."
  echo "Install with: npm i -g @mermaid-js/mermaid-cli"
  exit 1
fi

shopt -s nullglob
files=("$SCRIPT_DIR"/*.mmd)

if [ ${#files[@]} -eq 0 ]; then
  echo "No .mmd files found in $SCRIPT_DIR"
  exit 0
fi

for file in "${files[@]}"; do
  output="${file%.mmd}.png"
  echo "Rendering $(basename "$file") -> $(basename "$output")"
  mmdc -i "$file" -o "$output"
done

echo "Done. Rendered ${#files[@]} diagram(s)."
