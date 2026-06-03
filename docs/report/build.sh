#!/usr/bin/env bash
# Compile docs/report/report.md → PDF with KIU-oriented layout (Pandoc + XeLaTeX).
#
# Prerequisites:
#   pandoc, xelatex (texlive-xetex)
#   Optional: Times New Roman or Sylfaen installed for -V mainfont
#   Diagrams: run ../diagrams/render.sh first so appendix PNGs exist
#
# Usage (from repo root or this directory):
#   ./docs/report/build.sh
#   cd docs/report && ./build.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
REPORT_MD="$SCRIPT_DIR/report.md"
OUTPUT_PDF="$SCRIPT_DIR/report.pdf"

# Prefer Sylfaen on Windows/KIU setups; fall back to Times New Roman on Linux.
MAINFONT="${THESIS_MAINFONT:-Times New Roman}"
if fc-list : family 2>/dev/null | grep -qi 'Sylfaen'; then
  MAINFONT="${THESIS_MAINFONT:-Sylfaen}"
fi

if ! command -v pandoc >/dev/null 2>&1; then
  echo "Error: pandoc is not installed."
  exit 1
fi

if ! command -v xelatex >/dev/null 2>&1; then
  echo "Error: xelatex is not installed (install texlive-xetex)."
  exit 1
fi

if [[ ! -f "$REPORT_MD" ]]; then
  echo "Error: $REPORT_MD not found."
  exit 1
fi

cd "$SCRIPT_DIR"

echo "Building $OUTPUT_PDF (font: $MAINFONT)"

pandoc "$REPORT_MD" \
  -o "$OUTPUT_PDF" \
  --from=markdown+implicit_figures+smart \
  --pdf-engine=xelatex \
  --toc \
  --toc-depth=3 \
  --number-sections \
  --resource-path="$SCRIPT_DIR:$SCRIPT_DIR/../diagrams:$REPO_ROOT/docs/diagrams" \
  -V documentclass=report \
  -V fontsize=12pt \
  -V linestretch=1.5 \
  -V mainfont="$MAINFONT" \
  -V geometry:"left=3cm,right=1.5cm,top=2.5cm,bottom=2.5cm" \
  -V lang=en-US \
  -V colorlinks=true \
  -V linkcolor=blue \
  -V urlcolor=blue \
  -M title="AI-Powered Multi-Tenant Voice Reception and Business Automation Platform" \
  -M author="Aleksandre Pluzhnikovi; Luka Dumbadze" \
  -M institute="LEPL — Kutaisi International University, School of Computer Science, Bachelor of Computer Science"

echo "Done: $OUTPUT_PDF"
echo "Note: Title page (Annex N4) and Declaration (Article 4) are usually inserted via the official Word template;"
echo "      use this PDF for body chapters or merge with the KIU template after final editing."
