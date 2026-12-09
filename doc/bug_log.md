# DSD-8 Processor Bug Log

Times are marked “not measured” when elapsed time was not recorded during
baseline bring-up. No PR references are available for this local workspace.

| # | Date | Module | Symptom | Found by | Root cause | Time to fix | PR |
|---|---|---|---|---|---|---|---|
| 1 | 2026-12-01 | `tb_alu_example.v` | Unit test did not compile under Icarus Verilog `-g2005`. | unit test | The testbench selected a bit directly from a function-call result, syntax rejected by the selected Verilog mode. Stored the function result in a temporary vector before selecting bit 7. | Not measured | — |
| 2 | 2026-12-01 | `run_conformance.py` | DUT trace was empty even though compilation succeeded. | conformance diff | The runner relied on hierarchical parameter overrides for image/trace paths; Icarus ran with its default `program.hex`. The runner now stages the image as `program.hex` in an isolated per-test working directory. | Not measured | — |
| 3 | 2026-12-01 | `generate_baseline_suite.py` | Initial generated not-taken branch cases would have fallen into the failure path. | review | The first generator draft gave taken and not-taken cases the same control-flow template. It was corrected so the not-taken case falls through and a mistakenly taken branch targets FAIL. | Not measured | — |
| 4 | 2026-12-01 | `T22_arithmetic_shift_constructed.asm` | The first draft tested the sign after logical SHR, when the result's N flag no longer represented the original sign. | review | The sign condition is now captured by CMP and tested before shifting; the negative path shifts then restores bit 7. | Not measured | — |
| 5 | 2026-12-01 | `generate_baseline_suite.py` / T23 | PC-wrap test halted before reaching address `0x1FF`. | conformance diff | Padding length included a comment line that the assembler correctly ignores, leaving the image one instruction short. The generated image now contains 512 instruction words. | Not measured | — |
| 6 | 2026-12-03 | `spi_master.v` | Two consecutive CPU TX writes without an intervening RX read could prevent the second instruction from retiring indefinitely. | RTL review; consecutive-OUT dashboard regression | TX required both `!busy` and `!rx_valid`. Wait only for `!busy`; accepting a new TX clears RX-valid and discards any unread byte. | Not measured | — |
