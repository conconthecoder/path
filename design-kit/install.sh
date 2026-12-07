#!/bin/sh
# Install the Path design profile into the current project.
# POSIX sh. Needs curl only when downloading. Safe to run twice.
#
#   curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.sh | sh
#   curl -fsSL .../install.sh | sh -s -- --ref v1.0.0
#   sh design-kit/install.sh --dest ../other-app
#   sh design-kit/install.sh --force
#
# Run as a file, with no --ref and no --base, and it copies the kit beside this script.
# Piped to sh, it downloads from GitHub.

set -eu

REF="${PATH_DESIGN_REF:-main}"
SOURCE="${PATH_DESIGN_SOURCE:-}"
BASE="${PATH_DESIGN_BASE:-}"
DEST="${PATH_DESIGN_DEST:-.}"
FORCE=0
EXPLICIT_REF=0
EXPLICIT_SOURCE=0
EXPLICIT_BASE=0
KEPT=0

usage() {
  cat <<'EOF'
Usage: install.sh [--force] [--ref REF] [--source DIR] [--base URL] [--dest DIR]

Install the Path design profile into a project.

  --dest DIR     Project root (default: current directory)
  --source DIR   Copy from a local design-kit directory
  --ref REF      Git ref to download (default: main, or PATH_DESIGN_REF)
  --base URL     Download base (default: the raw GitHub URL for --ref)
  --force        Replace kit files and refresh the AGENTS.md / CLAUDE.md block

Environment: PATH_DESIGN_REF, PATH_DESIGN_SOURCE, PATH_DESIGN_BASE, PATH_DESIGN_DEST

Examples:
  curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.sh | sh
  curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.sh | sh -s -- --ref v1.0.0
  sh design-kit/install.sh --dest ../other-app
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --force)
      FORCE=1
      shift
      ;;
    --ref)
      [ $# -ge 2 ] || { echo "Missing value for --ref" >&2; exit 1; }
      REF=$2
      EXPLICIT_REF=1
      shift 2
      ;;
    --ref=*)
      REF=${1#--ref=}
      EXPLICIT_REF=1
      shift
      ;;
    --source)
      [ $# -ge 2 ] || { echo "Missing value for --source" >&2; exit 1; }
      SOURCE=$2
      EXPLICIT_SOURCE=1
      shift 2
      ;;
    --source=*)
      SOURCE=${1#--source=}
      EXPLICIT_SOURCE=1
      shift
      ;;
    --base)
      [ $# -ge 2 ] || { echo "Missing value for --base" >&2; exit 1; }
      BASE=$2
      EXPLICIT_BASE=1
      shift 2
      ;;
    --base=*)
      BASE=${1#--base=}
      EXPLICIT_BASE=1
      shift
      ;;
    --dest)
      [ $# -ge 2 ] || { echo "Missing value for --dest" >&2; exit 1; }
      DEST=$2
      shift 2
      ;;
    --dest=*)
      DEST=${1#--dest=}
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [ -z "$SOURCE" ] && [ "$EXPLICIT_SOURCE" -eq 0 ] && [ "$EXPLICIT_BASE" -eq 0 ] && [ "$EXPLICIT_REF" -eq 0 ]; then
  if [ -n "${0:-}" ] && [ -f "$0" ]; then
    SOURCE=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
  fi
fi

BASE=${BASE%/}

if [ -z "$SOURCE" ] && [ -z "$BASE" ]; then
  BASE="https://raw.githubusercontent.com/conconthecoder/path/${REF}/design-kit"
fi

if [ -n "$SOURCE" ] && [ ! -d "$SOURCE" ]; then
  echo "Design kit not found at $SOURCE" >&2
  exit 1
fi

mkdir -p "$DEST"

fetch_to() {
  fetch_rel=$1
  fetch_dest=$2
  if [ -n "$SOURCE" ]; then
    if [ ! -f "$SOURCE/$fetch_rel" ]; then
      echo "Missing $SOURCE/$fetch_rel" >&2
      exit 1
    fi
    cp "$SOURCE/$fetch_rel" "$fetch_dest"
  else
    fetch_url="$BASE/$fetch_rel"
    if ! curl -fsSL -o "$fetch_dest" -- "$fetch_url"; then
      echo "Failed to download $fetch_url" >&2
      exit 1
    fi
  fi
}

install_file() {
  install_rel=$1
  install_dest_rel=$2
  install_dest="$DEST/$install_dest_rel"
  mkdir -p "$(dirname "$install_dest")"
  install_tmp=$(mktemp)
  fetch_to "$install_rel" "$install_tmp"
  if [ -f "$install_dest" ] && cmp -s "$install_tmp" "$install_dest"; then
    echo "unchanged $install_dest_rel"
    rm -f "$install_tmp"
    return
  fi
  if [ -f "$install_dest" ] && [ "$FORCE" -ne 1 ]; then
    echo "kept $install_dest_rel (differs; re-run with --force to replace)"
    rm -f "$install_tmp"
    KEPT=$((KEPT + 1))
    return
  fi
  mv "$install_tmp" "$install_dest"
  chmod 644 "$install_dest"
  echo "installed $install_dest_rel"
}

block_matches() {
  match_file=$1
  match_snippet=$2
  match_tmp=$(mktemp)
  awk '
    /<!-- path-design:start -->/ { p = 1 }
    p { print }
    /<!-- path-design:end -->/ { if (p) exit }
  ' "$match_file" > "$match_tmp"
  if cmp -s "$match_tmp" "$match_snippet"; then
    rm -f "$match_tmp"
    return 0
  fi
  rm -f "$match_tmp"
  return 1
}

replace_block() {
  replace_file=$1
  replace_snippet=$2
  replace_tmp=$(mktemp)
  replace_inserted=0
  replace_skipping=0
  while IFS= read -r replace_line || [ -n "$replace_line" ]; do
    case "$replace_line" in
      "<!-- path-design:start -->")
        if [ "$replace_inserted" -eq 0 ]; then
          cat "$replace_snippet" >> "$replace_tmp"
          replace_inserted=1
        fi
        replace_skipping=1
        ;;
      "<!-- path-design:end -->")
        replace_skipping=0
        ;;
      *)
        if [ "$replace_skipping" -eq 0 ]; then
          printf '%s\n' "$replace_line" >> "$replace_tmp"
        fi
        ;;
    esac
  done < "$replace_file"
  mv "$replace_tmp" "$replace_file"
  chmod 644 "$replace_file"
}

apply_snippet() {
  apply_rel=$1
  apply_dest_rel=$2
  apply_dest="$DEST/$apply_dest_rel"
  apply_tmp=$(mktemp)
  fetch_to "$apply_rel" "$apply_tmp"
  if [ ! -f "$apply_dest" ] || [ ! -s "$apply_dest" ]; then
    mkdir -p "$(dirname "$apply_dest")"
    mv "$apply_tmp" "$apply_dest"
    chmod 644 "$apply_dest"
    echo "created $apply_dest_rel"
    return
  fi
  if grep -q "path-design:start" "$apply_dest"; then
    if block_matches "$apply_dest" "$apply_tmp"; then
      echo "unchanged $apply_dest_rel"
      rm -f "$apply_tmp"
      return
    fi
    if [ "$FORCE" -ne 1 ]; then
      echo "kept $apply_dest_rel (design block differs; re-run with --force to replace it)"
      rm -f "$apply_tmp"
      KEPT=$((KEPT + 1))
      return
    fi
    replace_block "$apply_dest" "$apply_tmp"
    rm -f "$apply_tmp"
    echo "updated $apply_dest_rel"
    return
  fi
  printf '\n' >> "$apply_dest"
  cat "$apply_tmp" >> "$apply_dest"
  rm -f "$apply_tmp"
  echo "updated $apply_dest_rel"
}

if [ -n "$SOURCE" ]; then
  echo "Installing Path design profile from $SOURCE into $DEST"
else
  echo "Installing Path design profile from $BASE into $DEST"
fi

install_file path-design.css design/path-design.css
install_file tokens.json design/tokens.json
install_file tailwind.preset.js design/tailwind.preset.js
install_file DESIGN.md design/DESIGN.md
install_file example.html design/example.html
install_file mark.svg design/mark.svg
install_file .cursor/rules/design-profile.mdc .cursor/rules/design-profile.mdc
apply_snippet snippets/AGENTS.md AGENTS.md
apply_snippet snippets/CLAUDE.md CLAUDE.md

cat <<EOF

Path design profile is in $DEST/design.

Import the stylesheet once:
  <link rel="stylesheet" href="design/path-design.css">
or
  import "./design/path-design.css"

Open design/example.html to see the components.
design/DESIGN.md is the whole spec. Paste that file into an agent when you want the look without the CSS.
Agents also read .cursor/rules/design-profile.mdc, AGENTS.md, and CLAUDE.md.

Tailwind v3: presets: [require("./design/tailwind.preset.js")]
EOF

if [ "$KEPT" -gt 0 ]; then
  echo ""
  echo "$KEPT file(s) already differed and were left in place. Run again with --force to replace them."
fi
