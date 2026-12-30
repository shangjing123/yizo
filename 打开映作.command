#!/bin/zsh
set -eu
cd "${0:A:h}"
if [[ "$(uname -m)" != arm64 && "$(sysctl -in hw.optional.arm64)" != 1 ]]; then
  echo '此版本需要 Apple 芯片 Mac。'
  exit 1
fi
if [[ ! -x 运行组件/bin/node ]]; then echo '请从 GitHub Releases 下载完整的 Yizo-macOS-arm64.zip 并解压。'; exit 1; fi
exec ./运行组件/bin/node app/launch.mjs "$@"
