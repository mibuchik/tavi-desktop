#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"

mkdir -p "$BIN_DIR" "$APPS_DIR" "$ICON_DIR"

cp "$APP_DIR/assets/brand/png/tavi-icon-512.png" "$ICON_DIR/tavi-desktop.png"

cat > "$BIN_DIR/tavi-desktop" <<EOF
#!/usr/bin/env bash
set -euo pipefail
APP_DIR=$(printf "%q" "$APP_DIR")
ELECTRON_BIN="\$APP_DIR/node_modules/.bin/electron"
if [[ ! -x "\$ELECTRON_BIN" ]]; then
  echo "tavi-desktop: electron binary not found. Run 'bun install && bun run build' in \$APP_DIR." >&2
  exit 1
fi
EXTRA=()
if [[ -n "\${WAYLAND_DISPLAY:-}" ]]; then
  EXTRA=(--ozone-platform=wayland --enable-features=UseOzonePlatform,WaylandWindowDecorations)
fi
exec "\$ELECTRON_BIN" "\$APP_DIR" --class=tavi-desktop "\${EXTRA[@]}" "\$@"
EOF
chmod +x "$BIN_DIR/tavi-desktop"

cat > "$APPS_DIR/tavi-desktop.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Tavi Desktop
Comment=Local Linux/Wayland AI workspace for Thread 1, Dabl 1, and Fimno 1
Exec="$BIN_DIR/tavi-desktop" %U
Icon=$ICON_DIR/tavi-desktop.png
Terminal=false
Categories=Development;
StartupWMClass=tavi-desktop
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi

echo "Installed launcher: $BIN_DIR/tavi-desktop"
echo "Installed desktop entry: $APPS_DIR/tavi-desktop.desktop"
echo "Installed icon: $ICON_DIR/tavi-desktop.png"
