#!/bin/bash
# Установник для Mac: packaging/mac/build.sh <тека з Training Trade.app> <версія> <куди>. Працює лише на macOS.
set -euo pipefail; H=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d); V=$2
mkdir -p "$T/root/Applications" "$T/scripts" "$T/res"; ditto "$1/Training Trade.app" "$T/root/Applications/Training Trade.app"; cp "$H/preinstall" "$H/postinstall" "$T/scripts/"
pkgbuild --analyze --root "$T/root" "$T/c.plist" >/dev/null
/usr/libexec/PlistBuddy -c "Set :0:BundleIsRelocatable false" -c "Set :0:BundleIsVersionChecked false" "$T/c.plist" # завжди в «Програми», навіть якщо копія лежить деінде
pkgbuild --root "$T/root" --component-plist "$T/c.plist" --scripts "$T/scripts" --identifier app.trainingtrade.desktop --version "$V" --install-location / "$T/app.pkg"
cat > "$T/res/welcome.html" <<'W'
<html><head><meta charset="utf-8"></head><body style="font:14px -apple-system"><h2>Training Trade</h2><p>Тренажер трейдингу: історія ринку свічка за свічкою.</p><p>Програма встановиться в «Програми» і відкриється сама. Якщо в тебе вже є старіша версія, вона заміниться. Угоди, малюнки й завантажена історія залишаться.</p></body></html>
W
cat > "$T/dist.xml" <<W
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="1"><title>Training Trade</title><welcome file="welcome.html"/><options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/><domains enable_localSystem="true"/><volume-check><allowed-os-versions><os-version min="12.0"/></allowed-os-versions></volume-check><choices-outline><line choice="a"/></choices-outline><choice id="a" title="Training Trade"><pkg-ref id="app.trainingtrade.desktop"/></choice><pkg-ref id="app.trainingtrade.desktop" version="$V">app.pkg</pkg-ref></installer-gui-script>
W
productbuild --distribution "$T/dist.xml" --package-path "$T" --resources "$T/res" "$3"; rm -rf "$T"
