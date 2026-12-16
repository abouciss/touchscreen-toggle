#!/usr/bin/env bash
# Remove the extension and the udev rule, and turn the touchscreen back on.
set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"
UUID=$(sed -n 's/.*"uuid": *"\([^"]*\)".*/\1/p' extension/metadata.json)
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"
RULE=/etc/udev/rules.d/99-touchscreen-toggle.rules

gnome-extensions disable "$UUID" 2>/dev/null || true
rm -rf "$DEST" "${XDG_CONFIG_HOME:-$HOME/.config}/touchscreen-toggle"

for attr in /sys/class/input/input*/inhibited; do
    [[ -w "$attr" ]] && echo 0 > "$attr" || true
done

if [[ -e "$RULE" ]]; then
    sudo rm -f "$RULE"
    sudo udevadm control --reload
    sudo udevadm trigger --subsystem-match=input --action=change
fi
echo "Uninstalled."
