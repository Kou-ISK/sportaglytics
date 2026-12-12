#!/bin/bash
set -euo pipefail

version="${1:?missing baseline version}"
directory="${2:?missing staging directory}"
case "$version" in
  0.27.0) digest=2c5fedd83a0b9866b9ddf591b2ca7793b14e544a0ad1ae5742ddc79108f14ba3 ;;
  0.31.0) digest=e6d78fb236b808e1b1063c7949b0d9dab3f83255da3c04a87a4cea3acd76a625 ;;
  *) echo 'Unsupported upgrade baseline' >&2; exit 2 ;;
esac
image="SporTagLytics-$version-arm64.dmg"
fetch() {
  curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
    "https://github.com/Kou-ISK/sportaglytics/releases/download/v$version/$image" -o "$directory/$image" >/dev/null
}
# A hosted runner can temporarily lose DNS after signing. Retry only that
# download once. A failed hash or a later upgrade step ends this execution.
fetch || {
  status=$?
  if [[ "$status" != 6 ]]; then exit "$status"; fi
  echo 'STEP pinned-image-dns-retry'
  sleep 2
  fetch
}
printf '%s  %s\n' "$digest" "$directory/$image" | shasum -a 256 -c - >&2
