#!/usr/bin/env python3
"""Generate the locally authored T01-T40-style DSD-8 regression programs."""

from pathlib import Path

HERE = Path(__file__).resolve().parent


def branch_checks(taken):
    conditions = [
        ("BEQ", "CMP R0, R0", True),
        ("BNE", "CMP R0, R1", True),
        ("BCS", "CMP R1, R0", True),
        ("BCC", "CMP R0, R1", True),
        ("BMI", "CMP R0, R1", True),
        ("BPL", "CMP R1, R0", True),
        ("BVS", "CMP R2, R3", True),
        ("BVC", "CMP R1, R0", True),
    ]
    lines = [
        "; Locally authored branch condition regression.",
        "        LDI R0, 0",
        "        LDI R1, 1",
        "        LDI R2, 0x80",
        "        LDI R3, 1",
    ]
    for index, (mnemonic, setup, _) in enumerate(conditions):
        if not taken:
            setup = {
                "BEQ": "CMP R0, R1",
                "BNE": "CMP R0, R0",
                "BCS": "CMP R0, R1",
                "BCC": "CMP R1, R0",
                "BMI": "CMP R1, R0",
                "BPL": "CMP R0, R1",
                "BVS": "CMP R1, R0",
                "BVC": "CMP R2, R3",
            }[mnemonic]
        if taken:
            lines += [setup, f"        {mnemonic} T{index}",
                      "        JMP FAIL", f"T{index}: NOP"]
        else:
            lines += [setup, f"        {mnemonic} FAIL", f"T{index}: NOP"]
    lines += ["        HLT", "FAIL:   LDI R7, 0xEE", "        HLT"]
    return "\n".join(lines) + "\n"


def make_programs():
    programs = {}

    programs["T01_ld_all_registers.asm"] = (
        "; Write every general-purpose register, including R0.\n"
        + "\n".join(f"        LDI R{i}, 0x{0x20 + i:02X}" for i in range(8))
        + "\n        HLT\n"
    )
    programs["T02_ldi_boundaries.asm"] = (
        "; LDI boundary values.\n"
        "        LDI R0, 0x00\n        LDI R1, 0x01\n"
        "        LDI R2, 0x7F\n        LDI R3, 0x80\n"
        "        LDI R4, 0xFF\n        HLT\n"
    )

    moves = ["; MOV expansion and all 64 source/destination pairs."]
    moves += [f"        LDI R{i}, 0x{0x31 + i:02X}" for i in range(8)]
    moves += [f"        MOV R{dst}, R{src}" for dst in range(8) for src in range(8)]
    moves += ["        HLT"]
    programs["T03_mov_register_pairs.asm"] = "\n".join(moves) + "\n"

    programs["T04_ldi_preserves_flags.asm"] = (
        "; LDI must preserve the equal comparison's Z flag.\n"
        "        LDI R0, 0x33\n        CMP R0, R0\n"
        "        LDI R1, 0xA5\n        BNE FAIL\n"
        "        BEQ PASS\n        JMP FAIL\n"
        "PASS:   HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T05_nop.asm"] = (
        "; NOP leaves architectural state unchanged and retires once.\n"
        "        NOP\n        NOP\n        NOP\n        HLT\n"
    )
    programs["T06_write_then_read.asm"] = (
        "; Immediate register write/read dependency.\n"
        "        LDI R1, 0x25\n        LDI R2, 0x17\n"
        "        ADD R3, R1, R2\n        HLT\n"
    )
    programs["T07_same_register_two_sources.asm"] = (
        "; Same register drives both ALU source ports.\n"
        "        LDI R2, 0x35\n        ADD R1, R2, R2\n        HLT\n"
    )
    programs["T08_all_alu_registers_alias.asm"] = (
        "; Destination and both sources alias.\n"
        "        LDI R3, 0x41\n        ADD R3, R3, R3\n        HLT\n"
    )
    programs["T09_uninitialized_memory_zero.asm"] = (
        "; Read all 256 unwritten DMEM locations; each must be zero.\n"
        "        LDI R0, 0\n        LDI R1, 1\n        LDI R2, 0\n"
        "LOOP:   LD R3, [R0]\n        CMP R3, R2\n"
        "        BNE FAIL\n        ADD R0, R0, R1\n        BNE LOOP\n"
        "        HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T10_store_load_edge_addresses.asm"] = (
        "; Store/load at DMEM addresses 0x00 and 0xFF.\n"
        "        LDI R0, 0\n        LDI R1, 0xA5\n"
        "        ST [R0], R1\n        LD R2, [R0]\n"
        "        LDI R0, 0xFF\n        LDI R1, 0x5A\n"
        "        ST [R0], R1\n        LD R3, [R0]\n        HLT\n"
    )
    programs["T11_memory_address_is_register_value.asm"] = (
        "; Address comes from R2's contents (0x10), not register index 2.\n"
        "        LDI R0, 2\n        LDI R1, 0xA5\n"
        "        ST [R0], R1\n        LDI R2, 0x10\n"
        "        LDI R3, 0x5A\n        ST [R2], R3\n"
        "        LD R4, [R2]\n        LD R5, [R0]\n        HLT\n"
    )
    programs["T12_store_register_as_address_and_data.asm"] = (
        "; ST [R3], R3 uses the same register as address and data.\n"
        "        LDI R3, 0xA5\n        ST [R3], R3\n"
        "        LD R4, [R3]\n        HLT\n"
    )
    programs["T13_walk_all_memory_addresses.asm"] = (
        "; Walk a one through every DMEM address and read each byte back.\n"
        "        LDI R0, 0\n        LDI R1, 1\n        LDI R2, 1\n"
        "LOOP:   ST [R0], R1\n        LD R3, [R0]\n"
        "        CMP R3, R1\n        BNE FAIL\n        SHL R1, R1\n"
        "        BNE NO_RESET\n        LDI R1, 1\n"
        "NO_RESET: ADD R0, R0, R2\n        BNE LOOP\n"
        "        HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T14_ld_preserves_flags.asm"] = (
        "; A load must not change flags produced by CMP.\n"
        "        LDI R0, 0\n        CMP R0, R0\n"
        "        LDI R1, 0x10\n        LD R2, [R1]\n"
        "        BEQ PASS\n        JMP FAIL\n"
        "PASS:   HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T15_add_carry_and_overflow_edges.asm"] = (
        "; ADD carry, signed overflow and sign boundaries.\n"
        "        LDI R0, 0xFF\n        LDI R1, 1\n"
        "        ADD R2, R0, R1\n        LDI R0, 0x80\n"
        "        ADD R2, R0, R0\n        LDI R0, 0x7F\n"
        "        ADD R2, R0, R1\n        HLT\n"
    )
    programs["T16_subtract_borrow_convention.asm"] = (
        "; SUB carry is one exactly when no borrow occurred.\n"
        "        LDI R0, 1\n        LDI R1, 2\n"
        "        SUB R2, R0, R1\n        SUB R2, R1, R0\n        HLT\n"
    )
    programs["T17_signed_overflow.asm"] = (
        "; Signed overflow: 7F+1 overflows; FF+1 does not.\n"
        "        LDI R0, 0x7F\n        LDI R1, 1\n"
        "        ADD R2, R0, R1\n        LDI R0, 0xFF\n"
        "        ADD R2, R0, R1\n        HLT\n"
    )
    programs["T18_logic_flag_clearing.asm"] = (
        "; Logical operations set Z/N from result and clear C/V.\n"
        "        LDI R0, 0xF0\n        LDI R1, 0x0F\n"
        "        SUB R2, R0, R1\n        AND R3, R0, R1\n"
        "        OR R3, R0, R1\n        XOR R3, R0, R0\n"
        "        LDI R0, 0x80\n        AND R3, R0, R0\n        HLT\n"
    )
    programs["T19_shift_carry_edges.asm"] = (
        "; SHL captures the outgoing MSB; SHR captures the outgoing LSB.\n"
        "        LDI R0, 0x81\n        SHL R1, R0\n"
        "        SHR R2, R0\n        HLT\n"
    )
    programs["T20_shr_is_logical.asm"] = (
        "; Logical SHR shifts zero into bit 7: 0x80 >> 1 = 0x40.\n"
        "        LDI R0, 0x80\n        SHR R1, R0\n        HLT\n"
    )
    programs["T21_cmp_flags_without_register_write.asm"] = (
        "; CMP changes flags but reports no register write.\n"
        "        LDI R0, 0x11\n        LDI R1, 0x22\n"
        "        CMP R0, R1\n        MOV R2, R0\n        HLT\n"
    )
    programs["T22_arithmetic_shift_constructed.asm"] = (
        "; Construct signed right shift using SHR, BMI and OR.\n"
        "        LDI R0, 0x80\n        LDI R5, 0\n"
        "        CMP R0, R5\n        BMI NEGATIVE\n"
        "        SHR R2, R0\n        JMP CHECK_POS\n"
        "NEGATIVE: SHR R2, R0\n        LDI R3, 0x80\n"
        "        OR R2, R2, R3\n"
        "CHECK_POS: LDI R0, 0x7F\n        SHR R4, R0\n"
        "        HLT\n"
    )
    pc_test = [
        "; Exercise backward JMP to zero, forward JMP, address 0x1FF, and PC wrap.",
        "        ADD R0, R0, R1",
        "        LDI R1, 1",
        "        CMP R0, R1",
        "        BCC BACK",
        "        BEQ JUMP_TO_LAST",
        "        JMP HALT",
        "BACK:   JMP 0",
        "HALT:   HLT",
        "JUMP_TO_LAST: JMP 0x1FF",
    ]
    while len(pc_test) < 512:
        pc_test.append("        NOP")
    pc_test.append("        NOP")
    programs["T23_pc_wrap_and_jump_targets.asm"] = "\n".join(pc_test) + "\n"
    programs["T24_all_conditional_branches_taken.asm"] = branch_checks(True)
    programs["T25_all_conditional_branches_not_taken.asm"] = branch_checks(False)
    programs["T26_branch_to_self_not_taken.asm"] = (
        "; A taken self-branch cannot escape without external state changes;\n"
        "; check that a self-targeting branch falls through when false.\n"
        "        LDI R0, 1\n        CMP R0, R0\n"
        "SELF:   BNE SELF\n        LDI R1, 0x5A\n        HLT\n"
    )
    programs["T27_branches_preserve_flags.asm"] = (
        "; Two branches consume the same flags without changing them.\n"
        "        LDI R0, 0x44\n        CMP R0, R0\n"
        "        BEQ SECOND\n        JMP FAIL\n"
        "SECOND: BEQ PASS\n        JMP FAIL\n"
        "PASS:   HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T28_unsigned_7f_80_ordering.asm"] = (
        "; Unsigned compare across 0x7F and 0x80.\n"
        "        LDI R0, 0x7F\n        LDI R1, 0x80\n"
        "        CMP R0, R1\n        BCC LESS\n        JMP FAIL\n"
        "LESS:   CMP R1, R0\n        BCS GREATER\n        JMP FAIL\n"
        "GREATER: HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T29_signed_ordering_from_flags.asm"] = (
        "; Signed less-than is N != V after CMP; test both orderings.\n"
        "        LDI R0, 0x80\n        LDI R1, 1\n"
        "        CMP R0, R1\n        BVS FIRST_OVF\n"
        "        BMI LESS\n        JMP FAIL\n"
        "FIRST_OVF: BPL LESS\n        JMP FAIL\n"
        "LESS:   CMP R1, R0\n        BVS SECOND_OVF\n"
        "        BMI FAIL\n        JMP GE\n"
        "SECOND_OVF: BPL FAIL\n        JMP GE\n"
        "GE:     HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T30_loop_exactly_256_times.asm"] = (
        "; Eight-bit increment loop retires its body exactly 256 times.\n"
        "        LDI R0, 0\n        LDI R1, 1\n"
        "LOOP:   ADD R0, R0, R1\n        BNE LOOP\n        HLT\n"
    )
    programs["T31_board_io.asm"] = (
        "; Runner drives switches=A5 and buttons=15 for this test.\n"
        "        IN R0, 0x00\n        IN R1, 0x01\n"
        "        OUT 0x02, R0\n        OUT 0x10, R0\n"
        "        OUT 0x11, R1\n        HLT\n"
    )
    programs["T32_unmapped_io.asm"] = (
        "; Unmapped reads return zero and writes are discarded.\n"
        "        IN R0, 0x7F\n        LDI R1, 0xA5\n"
        "        OUT 0x7F, R1\n        HLT\n"
    )
    programs["T33_io_and_dmem_are_independent.asm"] = (
        "; SLOW_ECHO, timer control/count, and DMEM remain independent.\n"
        "        LDI R0, 0x10\n        LDI R1, 0xA5\n"
        "        ST [R0], R1\n        OUT 0x40, R1\n"
        "        IN R2, 0x40\n        LD R3, [R0]\n"
        "        LDI R4, 2\n        OUT 0x31, R4\n"
        "        IN R5, 0x30\n        HLT\n"
    )
    programs["T34_slow_echo_handshake.asm"] = (
        "; Repeated SLOW_ECHO transfers must not be lost or duplicated.\n"
        "        LDI R0, 0x11\n        OUT 0x40, R0\n"
        "        IN R1, 0x40\n        LDI R0, 0xA5\n"
        "        OUT 0x40, R0\n        IN R2, 0x40\n"
        "        LDI R0, 0x5A\n        OUT 0x40, R0\n"
        "        IN R3, 0x40\n        HLT\n"
    )
    programs["T35_io_preserves_flags.asm"] = (
        "; IN/OUT leave the flags from CMP unchanged.\n"
        "        LDI R0, 0x33\n        CMP R0, R0\n"
        "        IN R1, 0x00\n        OUT 0x02, R1\n"
        "        BEQ PASS\n        JMP FAIL\n"
        "PASS:   HLT\nFAIL:   LDI R7, 0xEE\n        HLT\n"
    )
    programs["T36_multiply.asm"] = (
        "; Repeated-addition multiplication: 13 * 7 = 91.\n"
        "        LDI R1, 13\n        LDI R2, 7\n"
        "        LDI R3, 0\n        LDI R4, 1\n"
        "LOOP:   LDI R5, 0\n        CMP R2, R5\n"
        "        BEQ DONE\n        ADD R3, R3, R1\n"
        "        SUB R2, R2, R4\n        JMP LOOP\n"
        "DONE:   OUT 0x02, R3\n        HLT\n"
    )
    programs["T37_population_count.asm"] = (
        "; Count set bits in 0xB7 using SHR carry.\n"
        "        LDI R1, 0xB7\n        LDI R2, 0\n"
        "        LDI R3, 8\n        LDI R4, 1\n"
        "LOOP:   SHR R1, R1\n        BCC SKIP\n"
        "        ADD R2, R2, R4\n"
        "SKIP:   SUB R3, R3, R4\n        BNE LOOP\n"
        "        OUT 0x02, R2\n        HLT\n"
    )

    values = [9, 3, 7, 1, 8, 2, 6, 4]
    sort_lines = ["; Bubble-sort eight bytes ascending in DMEM[0..7]."]
    for addr, value in enumerate(values):
        sort_lines += [f"        LDI R0, {addr}", f"        LDI R1, {value}",
                       "        ST [R0], R1"]
    sort_lines += [
        "        LDI R1, 1", "        LDI R4, 7",
        "OUTER:  LDI R2, 0",
        "INNER:  MOV R3, R2", "        LD R5, [R3]",
        "        ADD R3, R3, R1", "        LD R6, [R3]",
        "        CMP R5, R6", "        BCS NO_SWAP",
        "        ST [R2], R6", "        ST [R3], R5",
        "NO_SWAP: ADD R2, R2, R1", "        CMP R2, R4",
        "        BCC INNER", "        SUB R4, R4, R1",
        "        BNE OUTER",
        "        LDI R2, 0", "        LDI R4, 8",
        "CHECK:  LD R5, [R2]", "        ADD R2, R2, R1",
        "        CMP R2, R4", "        BCC CHECK", "        HLT",
    ]
    programs["T38_bubble_sort_eight_bytes.asm"] = "\n".join(sort_lines) + "\n"

    values = [0x22, 0xF0, 0x04, 0x80, 0x13, 0xFF, 0x01, 0x44]
    minmax_lines = ["; Find unsigned max/min across eight DMEM bytes."]
    for addr, value in enumerate(values):
        minmax_lines += [f"        LDI R0, {addr}", f"        LDI R1, 0x{value:02X}",
                         "        ST [R0], R1"]
    minmax_lines += [
        "        LDI R0, 0", "        LD R2, [R0]", "        LD R3, [R0]",
        "        LDI R0, 1", "        LDI R1, 7", "        LDI R7, 1",
        "LOOP:   LD R4, [R0]", "        CMP R4, R2",
        "        BCC NEW_MAX", "MAX_DONE: CMP R4, R3",
        "        BCS MIN_DONE", "        MOV R3, R4",
        "MIN_DONE: ADD R0, R0, R7", "        SUB R1, R1, R7",
        "        BNE LOOP", "        HLT",
        "NEW_MAX: MOV R2, R4", "        JMP MAX_DONE",
    ]
    programs["T39_find_unsigned_min_max.asm"] = "\n".join(minmax_lines) + "\n"

    programs["T40_uart_echo.asm"] = (
        "; Runner supplies UART RX bytes 41, 42, 5A; echo and verify each.\n"
        "        LDI R1, 2\n        LDI R6, 3\n        LDI R7, 1\n"
        "POLL:   IN R0, 0x22\n        AND R2, R0, R1\n"
        "        BEQ POLL\n        IN R3, 0x21\n"
        "        OUT 0x20, R3\n        OUT 0x40, R3\n"
        "        IN R4, 0x40\n        CMP R3, R4\n"
        "        BNE FAIL\n        SUB R6, R6, R7\n"
        "        BNE POLL\n        HLT\n"
        "FAIL:   LDI R5, 0xEE\n        HLT\n"
    )

    if len(programs) != 40:
        raise RuntimeError(f"expected 40 test programs, got {len(programs)}")
    return programs


def main():
    for name, source in make_programs().items():
        (HERE / name).write_text(source, encoding="ascii")
    (HERE / "uart_rx.hex").write_text("41\n42\n5A\n", encoding="ascii")
    print(f"generated {len(make_programs())} local T01-T40-style programs")


if __name__ == "__main__":
    main()
