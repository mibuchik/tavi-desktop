#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

REPO="mibuchik/tavi-desktop"
TAG="${1:-latest}"
BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/tavi-desktop-runtime"

if [[ "$TAG" == "--help" || "$TAG" == "-h" ]]; then
  echo "Usage: bash install-linux.sh [latest|vMAJOR.MINOR.PATCH]"
  exit 0
fi

if [[ "$(uname -s)" != "Linux" || "$(uname -m)" != "x86_64" ]]; then
  echo "tavi-desktop installer currently ships prebuilt Linux x86_64 AppImages." >&2
  echo "Build from source: https://github.com/$REPO" >&2
  exit 1
fi

if [[ "$TAG" == "latest" ]]; then
  TAG="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)"
fi
if [[ ! "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([-+][A-Za-z0-9._+-]+)?$ ]]; then
  echo "Invalid release tag: $TAG" >&2
  exit 1
fi
VER="${TAG#v}"
BASE="https://github.com/$REPO/releases/download/$TAG"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

curl -fsSL "$BASE/SHA256SUMS.txt" -o "$TMP_DIR/SHA256SUMS.txt"

# Releases through v0.4.1 keep their original checksums and filenames.
for BRAND in Tavi XaLL; do
  ASSET="${BRAND}-Desktop-${VER}-linux-x86_64.AppImage"
  EXPECTED="$(awk -v asset="$ASSET" '$2 == asset || $2 == "*" asset { print tolower($1); exit }' "$TMP_DIR/SHA256SUMS.txt")"
  if [[ -n "$EXPECTED" ]]; then break; fi
done
if [[ ! "$EXPECTED" =~ ^[a-f0-9]{64}$ ]]; then
  echo "No valid AppImage checksum for $TAG." >&2
  exit 1
fi
echo "[tavi-desktop] Downloading $ASSET ($TAG)..."
curl -fsSL "$BASE/$ASSET" -o "$TMP_DIR/$ASSET"
ACTUAL="$(sha256sum "$TMP_DIR/$ASSET" | awk '{print $1}')"
if [[ -z "$EXPECTED" || "$EXPECTED" != "$ACTUAL" ]]; then
  echo "SHA-256 verification failed! expected=$EXPECTED actual=$ACTUAL" >&2
  exit 1
fi

mkdir -p "$BIN_DIR" "$APPS_DIR" "$APP_DIR"
install -m 755 "$TMP_DIR/$ASSET" "$APP_DIR/$ASSET"

cat > "$BIN_DIR/tavi-desktop" <<EOF
#!/usr/bin/env bash
set -euo pipefail
EXTRA=()
if [[ -n "\${WAYLAND_DISPLAY:-}" ]]; then
  EXTRA=(--ozone-platform=wayland --enable-features=UseOzonePlatform,WaylandWindowDecorations)
fi
exec $(printf "%q" "$APP_DIR/$ASSET") "\${EXTRA[@]}" "\$@"
EOF
chmod +x "$BIN_DIR/tavi-desktop"

cat > "$APPS_DIR/tavi-desktop.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Tavi Desktop
Comment=Local AI workspace for Thread 1, Dabl 1, and Fimno 1
Exec="$BIN_DIR/tavi-desktop" %U
Terminal=false
Categories=Development;Utility;
StartupWMClass=tavi-desktop
EOF

echo "[tavi-desktop] Installed $TAG (SHA-256 verified) -> $BIN_DIR/tavi-desktop"
