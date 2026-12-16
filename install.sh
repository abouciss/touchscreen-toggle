#!/usr/bin/env bash
# Install the extension for the current user and the udev rule system-wide.
#   ./install.sh          copy the extension
#   ./install.sh --link   symlink it instead (for development)
set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"
UUID=$(sed -n 's/.*"uuid": *"\([^"]*\)".*/\1/p' extension/metadata.json)
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"
RULE=/etc/udev/rules.d/99-touchscreen-toggle.rules

mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST"
if [[ "${1:-}" == "--link" ]]; then
    ln -s "$PWD/extension" "$DEST"
    echo "Linked $DEST -> $PWD/extension"
else
    cp -r extension "$DEST"
    echo "Copied extension to $DEST"
fi

GROUP=$(id -gn)
TMP=$(mktemp)
sed "s/@GROUP@/$GROUP/g" udev/99-touchscreen-toggle.rules.in > "$TMP"
if ! cmp -s "$TMP" "$RULE" 2>/dev/null; then
    echo "Installing udev rule to $RULE (needs sudo)"
    sudo install -m 0644 "$TMP" "$RULE"
    sudo udevadm control --reload
    sudo udevadm trigger --subsystem-match=input --action=change
else
    echo "udev rule already installed"
fi
rm -f "$TMP"

# On Wayland the shell only sees a new extension after a re-login, so
# `gnome-extensions enable` can fail; add it to the enabled list directly.
CURRENT=$(gsettings get org.gnome.shell enabled-extensions)
if [[ "$CURRENT" != *"'$UUID'"* ]]; then
    if [[ "$CURRENT" == "@as []" || "$CURRENT" == "[]" ]]; then
        NEW="['$UUID']"
    else
        NEW="${CURRENT%]}, '$UUID']"
    fi
    gsettings set org.gnome.shell enabled-extensions "$NEW"
fi
echo "Done. Log out and back in to load the extension."
