#!/usr/bin/env bash
# Prefer an installed rustup toolchain so cargo and rustc come from one release.
if command -v rustup >/dev/null 2>&1 && rustup which cargo >/dev/null 2>&1; then
  # Use rustup's proxies so helper tools such as rust-objcopy also get the
  # selected toolchain's library search path on macOS.
  rustup_bin="$(dirname "$(command -v rustup)")"
  if [[ -x "$rustup_bin/cargo" && -x "$rustup_bin/rustc" ]]; then
    export PATH="$rustup_bin:$PATH"
  fi
fi

# Encode flags separately so spaces in the project path are preserved.
# Rust panic messages and dependency metadata can otherwise expose home paths.
separator=$'\x1f'
flags="${CARGO_ENCODED_RUSTFLAGS:-}"
if [[ -z "$flags" && -n "${RUSTFLAGS:-}" ]]; then
  flags="${RUSTFLAGS// /$separator}"
fi
for mapping in "$HOME=/user" "$ROOT=/source/Cellarium"; do
  flags="${flags:+$flags$separator}--remap-path-prefix=$mapping"
done
export CARGO_ENCODED_RUSTFLAGS="$flags"
