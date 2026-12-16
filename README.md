# Touchscreen Toggle

A GNOME Shell extension that adds a **Touchscreen** toggle to Quick Settings (the menu
behind the clock, battery and volume icons in the top bar). Turn finger touch off when
you don't want it, such as when you're drawing with a stylus, cleaning the screen or
reading. Turn it back on with one click.

![The Touchscreen toggle in GNOME Quick Settings, switched off, with the touch-disabled icon in the top bar](screenshot.png)

- Only touchscreens are switched off. **Pens and styluses keep working**, and so do the
  touchpad and keyboard.
- While touch is off, a "touch disabled" icon appears in the top bar.
- Your choice survives logging out, rebooting, and suspend/resume.
- Touch always works on the **lock screen**, and it comes back if you disable or
  uninstall the extension. You can't get locked out of touch.
- No password prompts after the one-time setup.

Works on GNOME 45–51, on Wayland and X11.

## Install

```sh
git clone https://github.com/abouciss/touchscreen-toggle.git
cd touchscreen-toggle
./install.sh
```

Then **log out and back in**. On Wayland, GNOME only loads a newly installed extension
at login.

`install.sh` does two things:

1. Copies `extension/` to `~/.local/share/gnome-shell/extensions/touchscreen-toggle@local`
   and enables it. Use `./install.sh --link` to symlink it instead while you're working
   on the code.
2. Installs a udev rule to `/etc/udev/rules.d/99-touchscreen-toggle.rules`. This step
   asks for `sudo` once. The rule lets your user switch the touchscreen without root.
   See [How it works](#how-it-works).

## Uninstall

```sh
./uninstall.sh
```

This turns touch back on, removes the extension and its saved state, and deletes the
udev rule.

## How it works

Since Linux 5.11, each input device has an `inhibited` attribute in sysfs:

```
/sys/class/input/inputN/inhibited
```

Writing `1` to it makes the kernel drop all of that device's events, and writing `0`
restores them. That works on every compositor, which matters because GNOME on Wayland
has no setting for turning a touchscreen off.

The extension finds touchscreens by reading udev's database
(`/run/udev/data/+input:inputN`) for `ID_INPUT_TOUCHSCREEN=1`. A pen on the same
digitizer is a separate input device tagged `ID_INPUT_TABLET`, so it is never touched.

The attribute is normally writable only by root. The udev rule hands it to your user's
group whenever a touchscreen appears:

```
ACTION=="add|change", SUBSYSTEM=="input", KERNEL=="input*", ENV{ID_INPUT_TOUCHSCREEN}=="1", \
  RUN+="/usr/bin/chgrp <your group> /sys%p/inhibited", RUN+="/usr/bin/chmod 0664 /sys%p/inhibited"
```

The only thing this grants is the ability to switch touchscreens on and off.

When touch is turned off, the extension writes an empty marker file to
`~/.config/touchscreen-toggle/disabled`. On login, and whenever an input device is
re-added (for example after resume), it reapplies the saved state.

## Layout

```
extension/                       the GNOME Shell extension (uuid: touchscreen-toggle@local)
  extension.js                   Quick Settings toggle + sysfs logic
  metadata.json
  icons/touch-enabled-symbolic.svg
udev/99-touchscreen-toggle.rules.in   rule template (@GROUP@ is filled in by install.sh)
install.sh / uninstall.sh
```

## Troubleshooting

**The toggle doesn't appear.** Make sure you logged out and back in, then check:

```sh
gnome-extensions info touchscreen-toggle@local
journalctl -b /usr/bin/gnome-shell | grep -i touchscreen-toggle
```

**"Touchscreen toggle failed" notification.** The udev rule isn't active. Check that
your user can write to the attribute:

```sh
ls -l /sys/class/input/input*/inhibited   # the touchscreen's should be group-writable by you
```

If it isn't, run `./install.sh` again.

**"No touchscreen found".** udev doesn't classify any device as a touchscreen. Check
with `udevadm info /sys/class/input/inputN | grep ID_INPUT`.

## License

[MIT](LICENSE)
