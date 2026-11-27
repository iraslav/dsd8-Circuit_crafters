# Bug log

Required by Section 8.5 (R24) and worth marks under Verification
quality. Log every bug as you find it -- do not reconstruct this from
memory at the end of the semester. Keep the "found by" field honest;
the whole point is the pattern it reveals (bugs found by unit tests
cost minutes, bugs found at integration cost days).

| # | Date | Module | Symptom | Found by | Root cause | Time to fix | PR |
|---|------|--------|---------|----------|------------|--------------|----|
| 1 | 2026-11-27 | tb/tb_alu_example.v | `run_unit_tests` reported ERROR (compile failure), not the documented FAIL | unit test (Phase 0 baseline run) | line 89 bit-selected a function call result -- illegal in Verilog-2005 (and -g2012) | 10 min | direct fix |
| 2 | 2026-11-27 | scripts/run_conformance.py | DUT trace always empty; suite failed for the wrong reason (image never loaded) | review | Icarus 14.0 (Win) silently ignores nested `-P` overrides in every quoting form, mangles backslash paths, and exits 0 while printing errors on stderr | 45 min | direct fix (cwd-based harness driving) |
| 3 | 2026-11-27 | tb/tb_dsd8.v (FROZEN) | final (HLT) trace line can be lost when `retire` is registered; deterministic (one cycle parity per design), not random | review (validated with a reference model: 12/12 losses for one sample, 32/136 across 17 programs) | run-control `$fclose` races the trace writer's `$fdisplay` at the same posedge -- the two blocks are unordered. Smallest correct fix: one `#1;` before `$fclose`. HANDLED per team rules: pristine original preserved at `tb/frozen_original/`; the live `tb/tb_dsd8.v` remains untouched; fix applied ONLY to the clearly-labelled working copy `sim/tb_dsd8_fixed.v` (selectable via `run_conformance.py --harness fixed`). Regression demonstration: `scripts/run_hlt_race_demo.py` + `doc/hlt_race_demo.txt` -- registered-retire model loses the HLT line 10/10 with the frozen harness, 0/20 with the fix. INSTRUCTOR APPROVAL NOT YET OBTAINED. | 1.5 h | working copy only |
| 4 | 2026-11-27 | rtl/dsd8_top.v | `make lint` failed on the pristine template (4 UNUSEDSIGNAL warnings, Verilator 5.050) | review | placeholder had no `lint_off` pragmas for its unused ports, unlike the other skeletons | resolved by implementing dsd8_top (M3) | -- |
| 5 | 2026-11-27 | rtl/dsd8_cpu.v | Verilator -Wall UNDRIVEN: retire_pc/retire_ir had no drivers -- would have corrupted every trace line | review (lint during bring-up) | integration omission: the two trace assigns were never written | 5 min | direct fix |
| 6 | 2026-11-27 | rtl/dsd8_cpu.v | iverilog elaboration error: "Unable to bind flags_q/wb_data ... declaration after use" | review (conformance compile run) | signals declared below the instances that reference them | 10 min | direct fix |
| 7 | 2026-11-27 | tb/tb_control_unit.v | "during reset" check mismatched: DUT showed NOP behaviour | unit test | TB released rst_n before the check ran | 5 min | -- |
| 8 | 2026-11-27 | tb/tb_control_unit.v | "IN wait" check mismatched on wb_sel | unit test | TB expected wb_sel=3 during the stall; control_unit holds its default while rf_we=0 (architecturally irrelevant) | 5 min | -- |
| 9 | 2026-11-27 | tb/tb_instr_decoder.v | CMP/JMP vector mismatch: expected rs2=2, dir=0, DUT gave rs2=4, dir=1 | unit test | hand-decode error: 0xC123 bit8 is 1 (part of addr9) and bits[5:3]=100 | 5 min | -- |
| 10 | 2026-11-27 | tb/tb_instr_decoder.v | 9'h310 literal silently truncated to 0x110 (784 > 511), masking a wrong expectation | unit test (reviewed mismatch counts) | sized literal wider than its width -- iverilog truncates without failing the check | 5 min | -- |
| 11 | 2026-11-27 | tb/tb_dsd8_cpu.v | testbench did not compile: "$sformat() ... cannot be called as a function" | unit test (compile) | $sformat is a task in Verilog-2005; used the task form | 5 min | -- |
| 12 | 2026-11-27 | tb/tb_dsd8_top.v | seg_value/seg_enable never written; 7-seg checks failed | unit test | program vectors 0xE410/0xE611 encoded IN, not OUT (dir bit 0): correct words are 0xE510/0xE711 | 15 min | -- |
| 13 | 2026-11-27 | tb/tb_dsd8_top.v | seg check mismatch: got ~0x0F, expected ~0x10 | unit test | expectation derived from the instruction word's low bits instead of the written pattern | 5 min | -- |
| 14 | 2026-11-27 | rtl/alu.v | two separate 9-bit adders for ADD/SUB violated R15 (§5.7: one shared adder, or justify at review) | review (spec read end-to-end when the PDFs arrived) | initial implementation predates the spec document | 20 min | refactored to one adder (a + muxed ~b + carry-in); full regression re-run green |
| 15 | 2026-11-27 | rtl/dsd8_cpu.v | register read ports swapped for memory ops vs R18 (§6.3: port 1 = rs1 always, port 2 = rd for ST/OUT) | review (spec read end-to-end) | functionally equivalent first draft | 20 min | routing refactored to R18; conformance + demos re-verified |
| 16 | 2026-11-27 | report/index.html | Figure 1 drew the z,n,c,v arrow from ALU to the register-file row; Figure 3 had a stray `</text>` inside its style block | review (acceptance audit) | hand-authored SVG typos | 5 min | both fixed; figure re-checked in browser |
| 17 | 2026-11-27 | tests/student/S02_sub_cmp_borrow.asm | suite reported 3 failed checks (LEDs 0x53): expected CMP 3,5 but the program had already overwritten R3 with 3, so CMP 3,3 executed | unit test (the suite caught its own author) | test-program register-reuse bug -- CPU and golden simulator agreed perfectly on what actually executed | 10 min | restored R3=5 before the comparison; 10/10 pass |
| 18 | 2026-11-27 | tests/student/S09_hlt_semantics.asm | manifest expected 2 retired instructions; actual 3 | unit test | author miscounted the prologue (unused LDI R1 removed instead) | 5 min | test simplified; expectation corrected |

<!-- Add one row per bug. "Found by" must be one of the four categories
     above -- this is what your verification report's closure argument
     and the class-wide end-of-semester comparison depend on. -->
