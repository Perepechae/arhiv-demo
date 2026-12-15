#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [[ -n "${ACTIONLINT:-}" ]]; then
  actionlint_binary="$ACTIONLINT"
elif command -v actionlint >/dev/null 2>&1; then
  actionlint_binary="$(command -v actionlint)"
else
  # Official, pinned release; the archive is checked before its binary is used.
  # Other operating systems can supply an installed actionlint via PATH/ACTIONLINT.
  if [[ "$(uname -s)" != 'Linux' || "$(uname -m)" != 'x86_64' ]]; then
    echo 'Install actionlint 1.7.12 and add it to PATH, or set ACTIONLINT.' >&2
    exit 1
  fi
  actionlint_temporary="$(mktemp -d "${TMPDIR:-/tmp}/arhiv-actionlint.XXXXXXXX")"
  trap 'rm -rf -- "$actionlint_temporary"' EXIT
  actionlint_archive="$actionlint_temporary/actionlint.tar.gz"
  curl --fail --silent --show-error --location --retry 3 \
    'https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz' \
    --output "$actionlint_archive"
  printf '%s  %s\n' \
    '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8' \
    "$actionlint_archive" | sha256sum --check --status
  tar -xzf "$actionlint_archive" -C "$actionlint_temporary" actionlint
  actionlint_binary="$actionlint_temporary/actionlint"
fi

"$actionlint_binary" -version
"$actionlint_binary" -color .github/workflows/ci.yml .github/workflows/pages.yml
