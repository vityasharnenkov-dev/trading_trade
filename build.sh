#!/bin/bash
# Збирає dist/: zip для Mac і Windows, двигуни для автооновлення та SHA256SUMS. Потрібні go, python3, zip, rsrc; на Linux ще rcodesign.
set -euo pipefail; cd "$(dirname "$0")"; rm -rf dist; mkdir -p dist/tmp; V=$(cat VERSION); export CGO_ENABLED=0
RSRC=${RSRC:-$(command -v rsrc || echo "$(go env GOPATH)/bin/rsrc")}
sign() { if command -v codesign >/dev/null; then codesign --force --sign - "$1"; else "${RCODESIGN:-rcodesign}" sign "$1"; fi; } # локальний підпис без сертифіката: без нього Apple silicon не запускає файл
sed "s/@VERSION@/$V/g" packaging/Info.plist > dist/tmp/Info.plist
for a in arm64 amd64; do # на Mac збираємо з власним вікном; опис програми вкладаємо і в сам файл, бо оновлений двигун працює поза .app
  if [ "$(uname)" = Darwin ]; then export CGO_ENABLED=1 CGO_LDFLAGS_ALLOW='-Wl,-sectcreate.*' CGO_LDFLAGS="-Wl,-sectcreate,__TEXT,__info_plist,$PWD/dist/tmp/Info.plist"; fi
  GOOS=darwin GOARCH=$a go build -trimpath -ldflags "-s -w -X main.version=$V" -o dist/tmp/mac-$a .
done; export CGO_ENABLED=0; unset CGO_LDFLAGS CGO_LDFLAGS_ALLOW
if command -v lipo >/dev/null; then lipo -create -output dist/training-trade-mac dist/tmp/mac-arm64 dist/tmp/mac-amd64; else python3 packaging/fat.py dist/training-trade-mac dist/tmp/mac-arm64 dist/tmp/mac-amd64; fi; chmod +x dist/training-trade-mac
APP="dist/tmp/Training Trade.app/Contents"; mkdir -p "$APP/MacOS" "$APP/Resources"; cp dist/training-trade-mac "$APP/MacOS/training-trade"
cp dist/tmp/Info.plist "$APP/Info.plist"; cp packaging/icon.icns "$APP/Resources/"; cp -r web/data "$APP/Resources/"
sign dist/training-trade-mac; sign "dist/tmp/Training Trade.app"
"$RSRC" -arch amd64 -manifest packaging/app.manifest -ico packaging/icon.ico -o rsrc_windows_amd64.syso
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui -X main.version=$V" -o dist/training-trade-windows.exe .
cp dist/training-trade-windows.exe "dist/tmp/Training Trade.exe"
(cd dist/tmp && zip -qry ../Training-Trade-Mac.zip "Training Trade.app" && zip -q ../Training-Trade-Windows.zip "Training Trade.exe"); rm -rf dist/tmp
(cd dist; if command -v sha256sum >/dev/null; then sha256sum training-trade-* *.zip; else shasum -a 256 training-trade-* *.zip; fi > SHA256SUMS); ls -la dist
