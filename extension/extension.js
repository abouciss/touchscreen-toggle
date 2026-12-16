import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Clutter from 'gi://Clutter';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {QuickToggle, SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';

// Touchscreens are switched off with the kernel's per-device `inhibited`
// attribute. A udev rule (udev/99-touchscreen-toggle.rules.in) makes that attribute
// writable by the logged-in user, so no password prompt is needed.

const STATE_FILE = GLib.build_filenamev([GLib.get_user_config_dir(), 'touchscreen-toggle', 'disabled']);

function touchscreenAttrs() {
    const attrs = [];
    const dir = Gio.File.new_for_path('/sys/class/input');
    const children = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    let info;
    while ((info = children.next_file(null))) {
        const name = info.get_name();
        if (!/^input\d+$/.test(name))
            continue;
        try {
            const [, bytes] = GLib.file_get_contents(`/run/udev/data/+input:${name}`);
            if (new TextDecoder().decode(bytes).includes('\nE:ID_INPUT_TOUCHSCREEN=1'))
                attrs.push(`/sys/class/input/${name}/inhibited`);
        } catch {}
    }
    children.close(null);
    return attrs;
}

function setInhibited(inhibited) {
    const attrs = touchscreenAttrs();
    if (attrs.length === 0)
        throw new Error('No touchscreen found');
    // Write in place: sysfs attributes cannot be replaced atomically.
    for (const path of attrs)
        GLib.file_set_contents_full(path, inhibited ? '1' : '0', GLib.FileSetContentsFlags.NONE, 0o664);
}

const TouchToggle = GObject.registerClass(
class TouchToggle extends QuickToggle {
    _init(onIcon) {
        super._init({title: 'Touchscreen', gicon: onIcon, toggleMode: true});
    }
});

const TouchIndicator = GObject.registerClass(
class TouchIndicator extends SystemIndicator {
    _init(extension) {
        super._init();
        this._onIcon = Gio.icon_new_for_string(`${extension.path}/icons/touch-enabled-symbolic.svg`);
        this._offIcon = Gio.ThemedIcon.new('touch-disabled-symbolic');

        // Top-bar icon, shown only while the touchscreen is off.
        this._panelIcon = this._addIndicator();
        this._panelIcon.gicon = this._offIcon;

        this._toggle = new TouchToggle(this._onIcon);
        this.quickSettingsItems.push(this._toggle);

        let disabled = false;
        try {
            disabled = GLib.file_test(STATE_FILE, GLib.FileTest.EXISTS);
        } catch {}
        this._apply(!disabled, false);

        this._toggle.connect('clicked', () => this._apply(this._toggle.checked, true));

        // Reapply after resume or a re-probe of the device.
        // GNOME 46+ reaches the backend through the stage's context;
        // the old global getter is gone in newer Mutter.
        const backend = global.stage.context?.get_backend?.() ?? Clutter.get_default_backend();
        this._seat = backend.get_default_seat();
        this._seatId = this._seat.connect('device-added', () => {
            if (this._reapplyId)
                GLib.source_remove(this._reapplyId);
            this._reapplyId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                this._reapplyId = 0;
                if (!this._enabled)
                    this._apply(false, false);
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _apply(enabled, fromUser) {
        try {
            setInhibited(!enabled);
            this._enabled = enabled;
            if (fromUser) {
                if (enabled) {
                    GLib.unlink(STATE_FILE);
                } else {
                    GLib.mkdir_with_parents(GLib.path_get_dirname(STATE_FILE), 0o755);
                    GLib.file_set_contents(STATE_FILE, '');
                }
            }
        } catch (e) {
            console.error(`touchscreen-toggle: ${e.message}`);
            if (fromUser)
                Main.notifyError('Touchscreen toggle failed', e.message.includes('ermission')
                    ? 'Run install.sh from the touchscreen-toggle repo to install the udev rule.'
                    : e.message);
            // Keep showing the real state the write failed to change.
            enabled = this._enabled ?? true;
            this._enabled = enabled;
        }
        this._toggle.checked = enabled;
        this._toggle.subtitle = enabled ? null : 'Off';
        this._toggle.gicon = enabled ? this._onIcon : this._offIcon;
        this._panelIcon.visible = !enabled;
    }

    destroy() {
        if (this._reapplyId)
            GLib.source_remove(this._reapplyId);
        this._seat.disconnect(this._seatId);
        // Never leave the touchscreen dead once the extension is off
        // (this also runs on screen lock, so touch works on the lock screen).
        try {
            setInhibited(false);
        } catch {}
        this.quickSettingsItems.forEach(item => item.destroy());
        super.destroy();
    }
});

export default class TouchscreenToggleExtension extends Extension {
    enable() {
        this._indicator = new TouchIndicator(this);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        this._indicator.destroy();
        this._indicator = null;
    }
}
