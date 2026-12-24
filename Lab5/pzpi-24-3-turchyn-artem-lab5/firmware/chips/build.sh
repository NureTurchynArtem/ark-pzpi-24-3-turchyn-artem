#!/bin/sh
# Збирає модель датчика дотику touch-pad.chip.c у модуль WebAssembly для Wokwi.
# Потрібен Docker; повторна збірка потрібна лише після зміни вихідного коду.
set -e
cd "$(dirname "$0")"
docker run --rm -v "$PWD:/src" wokwi/builder-clang-wasm:latest \
  clang --target=wasm32-unknown-wasi --sysroot /opt/wasi-libc -O2 -Wall -Werror \
  -nostartfiles -Wl,--import-memory -Wl,--export-table -Wl,--no-entry \
  -o touch-pad.chip.wasm touch-pad.chip.c -lm
ls -l touch-pad.chip.wasm
