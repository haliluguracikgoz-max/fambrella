#!/bin/sh
# Makes the files that are not kept in the repository: the label fonts, the icon sheet, and MapLibre
# for the preview page. Run it once after `npm ci`; the Dockerfile does the same.
set -eu
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT

# Noto Sans as glyph files, for all scripts the app's typefaces do not have. Git checks the content
# against the commit id.
git init -q "$temp/noto"
git -C "$temp/noto" fetch -q --depth 1 https://github.com/protomaps/basemaps-assets 028c18f713baecad011301ff7a69acc39bcc2ae7
git -C "$temp/noto" checkout -q FETCH_HEAD -- fonts

fetch() { # <sha256> <address>
  file="$temp/$(basename "$2")"
  curl -fsSL --retry 3 -o "$file" "$2"
  echo "$1  $file" | sha256sum -c - > /dev/null
}
figtree=https://raw.githubusercontent.com/erikdkennedy/figtree/032dfa7fe219ef3a02890d6d3add84eacc9aebfe
plex=https://raw.githubusercontent.com/google/fonts/702964cf46bd1bf33d0745d24bbaac33edf8b8af/ofl/ibmplexsansarabic
fetch 448d74e778cc9774db27bd86cf451bba982b2e4dc348f610390eb6e3439cf6ca "$figtree/fonts/ttf/Figtree-Regular.ttf"
fetch 358a4de79ae6c3fd7c6a54fcd778c1101ba376af75b8463e715df6988387bc19 "$figtree/fonts/ttf/Figtree-Medium.ttf"
fetch 6f611412270a132bbac838da9259d4c68569b4175f3b3b8fa3fa36a30b56dab9 "$plex/IBMPlexSansArabic-Regular.ttf"
fetch b8363ab9f733dfa4f8e96b8b2102c24b5cf4110fb96d1d3d9a9412f6fb49cf74 "$plex/IBMPlexSansArabic-Medium.ttf"

mkdir -p assets/fonts assets/preview
fetch 140d37233e7f3ce7313798befa9600893bcceaf41a55fa0fa5ad52f7f657a268 "$figtree/OFL.txt"
mv "$temp/OFL.txt" assets/fonts/OFL-Figtree.txt
fetch 7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da "$plex/OFL.txt"
mv "$temp/OFL.txt" assets/fonts/OFL-IBMPlexSansArabic.txt
cp "$temp/noto/fonts/OFL.txt" assets/fonts/OFL-NotoSans.txt
node scripts/glyphs.ts "$temp" "$temp/noto/fonts"
node scripts/icons.ts

for file in maplibre-gl.mjs maplibre-gl-worker.mjs maplibre-gl.css; do
  cp "node_modules/maplibre-gl/dist/$file" assets/preview/
done
echo "Fonts, icons and MapLibre are in place"
