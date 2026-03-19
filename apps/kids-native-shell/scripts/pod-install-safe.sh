#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUBY_BIN_DIR="/opt/homebrew/opt/ruby/bin"
GEM_BIN_DIR="/opt/homebrew/lib/ruby/gems/4.0.0/bin"

if [ -d "$GEM_BIN_DIR" ]; then
  export PATH="$GEM_BIN_DIR:$PATH"
fi

if [ -d "$RUBY_BIN_DIR" ]; then
  export PATH="$RUBY_BIN_DIR:$PATH"
fi

if [ -n "${RUBYOPT:-}" ]; then
  export RUBYOPT="$RUBYOPT -r$SCRIPT_DIR/cocoapods-null-path-guard.rb"
else
  export RUBYOPT="-r$SCRIPT_DIR/cocoapods-null-path-guard.rb"
fi

pod install "$@"
