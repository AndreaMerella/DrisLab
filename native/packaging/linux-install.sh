#!/bin/sh
# NOKT for Linux: installs the VST3 for your user and puts the app on your PATH.
set -e
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$HOME/.vst3" "$HOME/.local/bin"
rm -rf "$HOME/.vst3/NOKT.vst3"
cp -R "$here/NOKT.vst3" "$HOME/.vst3/"
cp "$here/NOKT" "$here/dris-render" "$HOME/.local/bin/"
chmod +x "$HOME/.local/bin/NOKT" "$HOME/.local/bin/dris-render"
echo "NOKT installed:"
echo "  plugin  ~/.vst3/NOKT.vst3  (rescan plug-ins in your DAW)"
echo "  app     ~/.local/bin/NOKT  (run: NOKT)"
