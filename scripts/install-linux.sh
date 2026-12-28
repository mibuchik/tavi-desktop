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

ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"
mkdir -p "$BIN_DIR" "$APPS_DIR" "$APP_DIR" "$ICON_DIR"

# Embed public/tavi.svg on a square canvas so older AppImages also get the new launcher icon.
cat > "$ICON_DIR/tavi-desktop.svg" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 -143.5 1243.587374 1243.587374">
<g transform="translate(-100.463818,1028.742552) scale(0.100000,-0.100000)"
fill="#ef4f2b" stroke="none">
<path d="M3265 10279 c-901 -60 -1618 -442 -2005 -1069 -788 -1276 315 -2975
2362 -3639 205 -66 642 -171 656 -156 2 1 -43 31 -100 65 -557 336 -994 765
-1173 1153 -290 628 -64 1263 556 1564 667 324 1674 160 3167 -513 598 -270
1109 -550 2194 -1203 81 -48 85 -55 41 -65 -379 -90 -1956 -532 -2393 -671
-80 -25 -194 -61 -255 -80 -165 -51 -617 -208 -810 -280 -243 -92 -510 -199
-730 -295 -66 -29 -145 -63 -175 -75 -620 -261 -1301 -678 -1760 -1078 -986
-860 -1209 -1779 -610 -2513 504 -616 1342 -841 2303 -619 338 79 744 237
1035 403 39 23 105 61 145 83 734 419 1567 1234 2616 2559 459 579 733 921
843 1052 853 1014 1685 1576 3133 2120 321 120 683 234 1025 323 167 44 158
47 -115 41 -1038 -23 -2230 -280 -3758 -808 -159 -55 -290 -98 -291 -97 -2 2
-45 69 -96 149 -322 502 -701 967 -1190 1464 -1478 1499 -3134 2284 -4615
2185z m4650 -5449 c-33 -64 -118 -207 -215 -360 -40 -63 -112 -180 -160 -260
-599 -999 -823 -1337 -1105 -1666 -435 -505 -903 -751 -1341 -704 -544 58
-874 480 -714 912 113 308 470 676 940 968 47 29 112 70 145 90 479 299 1719
845 2380 1049 108 33 102 35 70 -29z"/>
</g>
</svg>
SVG

install -m 755 "$TMP_DIR/$ASSET" "$APP_DIR/$ASSET"

cat > "$BIN_DIR/tavi-desktop" <<EOF
#!/usr/bin/env bash
set -euo pipefail
EXTRA=()
if [[ -n "\${WAYLAND_DISPLAY:-}" ]]; then
  EXTRA=(--ozone-platform=wayland --enable-features=UseOzonePlatform,WaylandWindowDecorations)
fi
exec $(printf "%q" "$APP_DIR/$ASSET") --class=tavi-desktop "\${EXTRA[@]}" "\$@"
EOF
chmod +x "$BIN_DIR/tavi-desktop"

cat > "$APPS_DIR/tavi-desktop.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Tavi Desktop
Comment=Local AI workspace for Thread 1, Dabl 1, and Fimno 1
Exec="$BIN_DIR/tavi-desktop" %U
Icon=$ICON_DIR/tavi-desktop.svg
Terminal=false
Categories=Development;
StartupWMClass=tavi-desktop
EOF

echo "[tavi-desktop] Installed $TAG (SHA-256 verified) -> $BIN_DIR/tavi-desktop"
