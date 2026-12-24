#!/bin/sh
# Renders every diagram page here to ../../public/assets/<name>.png at 2x.
cd "$(dirname "$0")"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for f in [!_]*.html; do
  name="${f%.html}"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
    --window-size=1024,560 --virtual-time-budget=5000 --allow-file-access-from-files \
    --screenshot="../../public/assets/$name.png" "file://$PWD/$f" >/dev/null 2>&1
  echo "rendered $name.png"
done
