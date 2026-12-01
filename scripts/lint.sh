#!/usr/bin/env bash
# lint.sh -- static checks on the processor RTL and datapath modules.
#
# This is the first CI job (Section on the CI pipeline in the deck):
# it catches inferred latches, width mismatches and other synthesis
# hazards *before* anything is simulated. "No inferred latches" is a
# named criterion under Design quality in the mark allocation -- do
# not silence a real warning here, fix it.
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v verilator >/dev/null 2>&1; then
    echo "verilator not found -- install it (apt-get install verilator, or see"
    echo "https://verilator.org/guide/latest/install.html) before running lint."
    exit 1
fi

echo "Linting processor RTL and datapath modules with Verilator"
verilator --lint-only -Wall --top-module dsd8_top rtl/*.v tb/alu.v tb/flags_reg.v tb/register_file.v
echo "lint: clean"
