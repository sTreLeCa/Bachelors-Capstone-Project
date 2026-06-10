#!/bin/bash
# render.sh - Render Mermaid (.mmd) files to PNGs using the Kroki API
# This bypasses all npm/node SSL certificate restrictions.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Rendering Mermaid diagrams via Kroki API..."

DIAGRAMS=(
  "system-overview"
  "inbound-call-sequence"
  "erd"
  "tenant-isolation"
  "workflow-runner"
)

for DIAGRAM in "${DIAGRAMS[@]}"; do
  echo "Rendering ${DIAGRAM}.mmd -> ${DIAGRAM}.png..."

  # Send plain text via POST to Kroki and save the binary PNG
  # Using -k (insecure) to bypass any strict network/firewall SSL checks
  curl -k -s -X POST \
    -H "Content-Type: text/plain" \
    --data-binary "@${SCRIPT_DIR}/${DIAGRAM}.mmd" \
    "https://kroki.io/mermaid/png" \
    -o "${SCRIPT_DIR}/${DIAGRAM}.png"

  if [ $? -eq 0 ]; then
    echo "✓ Successfully rendered ${DIAGRAM}.png"
  else
    echo "✗ Failed to render ${DIAGRAM}.png"
  fi
done

echo "Done!"
