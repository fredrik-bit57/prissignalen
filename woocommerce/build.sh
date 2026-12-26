#!/bin/sh
# Packs the plugin as a file WordPress can install, with the PHP library and the list of categories in it.
set -eu
cd "$(dirname "$0")"
tools=../site/oppen-prislapp/verktyg
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -r oppen-prislapp "$work/"
cp "$tools/OppenPrislapp.php" "$tools/../kategorier.json" "$work/oppen-prislapp/includes/"
rm -f "$tools/oppen-prislapp-woocommerce.zip"
out=$(cd "$tools" && pwd)/oppen-prislapp-woocommerce.zip
(cd "$work" && zip -qr "$out" oppen-prislapp)
