// tb_alu.v -- the full ALU verification testbench (Section 8.5, R24-R25)
// Pattern per tb/README.md: expected results are computed by the three
// reference functions below -- a second, independent statement of
// Section 2.3 (a third lives in tools/dsd8sim.py) -- NOT by copying the
// DUT's logic.
//
// What it covers:
//   - directed vectors: every opcode 0x4..0xB with the documented
//     corner-case operands 0x00/0x01/0x7F/0x80/0xFF as BOTH operands
//     (R25), plus the classic overflow/borrow/carry cases;
//   - constrained-random loop: 12,000 operand pairs (>= R24's 10,000)
//     over all eight opcodes, from a fixed xorshift32 seed so the run is
//     deterministic and reproducible for the verification report;
//   - coverage evidence (R25): per-corner counters for both operand
//     slots, printed at the end -- the verification report pastes these
//     numbers rather than asserting coverage.

`timescale 1ns/1ps

module tb_alu;

    reg  [7:0] a, b;
    reg  [3:0] op;
    wire [7:0] result;
    wire       flag_z, flag_n, flag_c, flag_v;

    integer errors;
    integer directed_count;
    integer random_count;

    alu dut (
        .a(a), .b(b), .op(op),
        .result(result),
        .flag_z(flag_z), .flag_n(flag_n), .flag_c(flag_c), .flag_v(flag_v)
    );

    // ---- independent reference model (Section 2.3) ----
    function [7:0] expected_result;
        input [7:0] fa, fb;
        input [3:0] fop;
        reg [8:0] add9, sub9;
        begin
            add9 = {1'b0, fa} + {1'b0, fb};
            sub9 = {1'b0, fa} + {1'b0, ~fb} + 9'h001;
            case (fop)
                4'h4: expected_result = add9[7:0];
                4'h5: expected_result = sub9[7:0];
                4'h6: expected_result = fa & fb;
                4'h7: expected_result = fa | fb;
                4'h8: expected_result = fa ^ fb;
                4'h9: expected_result = {fa[6:0], 1'b0};
                4'hA: expected_result = {1'b0, fa[7:1]};
                4'hB: expected_result = sub9[7:0];   // CMP: same arithmetic, caller discards it
                default: expected_result = 8'h00;
            endcase
        end
    endfunction

    function expected_carry;
        input [7:0] fa, fb;
        input [3:0] fop;
        reg [8:0] add9, sub9;
        begin
            add9 = {1'b0, fa} + {1'b0, fb};
            sub9 = {1'b0, fa} + {1'b0, ~fb} + 9'h001;
            case (fop)
                4'h4: expected_carry = add9[8];
                4'h5, 4'hB: expected_carry = sub9[8];   // C=1 means NO borrow
                4'h9: expected_carry = fa[7];
                4'hA: expected_carry = fa[0];
                default: expected_carry = 1'b0;         // AND/OR/XOR clear C
            endcase
        end
    endfunction

    function expected_overflow;
        input [7:0] fa, fb;
        input [3:0] fop;
        reg [7:0] full_result;
        reg result7, a7;
        begin
            full_result = expected_result(fa, fb, fop);
            a7 = fa[7];
            result7 = full_result[7];
            case (fop)
                4'h4:    expected_overflow = (fa[7] == fb[7]) && (result7 != a7);
                4'h5, 4'hB: expected_overflow = (fa[7] != fb[7]) && (result7 != a7);
                default: expected_overflow = 1'b0;
            endcase
        end
    endfunction

    // ---- deterministic xorshift32: no dependence on $random seeding ----
    reg [31:0] rng;
    function [31:0] xorshift32;
        input [31:0] s;
        reg [31:0] x;
        begin
            x = s;
            x = x ^ (x << 13);
            x = x ^ (x >> 17);
            x = x ^ (x << 5);
            xorshift32 = x;
        end
    endfunction

    // ---- R25 corner-operand coverage counters: a-slot and b-slot ----
    reg [31:0] corner_a [0:4];   // 0x00, 0x01, 0x7F, 0x80, 0xFF
    reg [31:0] corner_b [0:4];
    reg [7:0]  corners [0:4];

    task check(input [7:0] ta, input [7:0] tb, input [3:0] top, input [127:0] label);
        reg [7:0] exp_result;
        reg       exp_z, exp_n, exp_c, exp_v;
        integer   k;
        begin
            a = ta; b = tb; op = top;
            #1;
            exp_result = expected_result(ta, tb, top);
            exp_z = (exp_result == 8'h00);
            exp_n = exp_result[7];
            exp_c = expected_carry(ta, tb, top);
            exp_v = expected_overflow(ta, tb, top);

            if (result !== exp_result || flag_z !== exp_z || flag_n !== exp_n
                    || flag_c !== exp_c || flag_v !== exp_v) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): a=%02h b=%02h op=%0h -> got result=%02h z=%b n=%b c=%b v=%b, expected result=%02h z=%b n=%b c=%b v=%b",
                          label, ta, tb, top, result, flag_z, flag_n, flag_c, flag_v,
                          exp_result, exp_z, exp_n, exp_c, exp_v);
            end

            // corner-coverage bookkeeping
            for (k = 0; k < 5; k = k + 1) begin
                if (ta == corners[k]) corner_a[k] = corner_a[k] + 1;
                if (tb == corners[k]) corner_b[k] = corner_b[k] + 1;
            end
        end
    endtask

    integer i, k;
    reg covered;

    initial begin
        errors = 0;
        directed_count = 0;
        random_count = 0;
        corners[0] = 8'h00; corners[1] = 8'h01; corners[2] = 8'h7F;
        corners[3] = 8'h80; corners[4] = 8'hFF;
        for (k = 0; k < 5; k = k + 1) begin
            corner_a[k] = 0; corner_b[k] = 0;
        end

        // ---- directed phase: every opcode, corner operands in BOTH slots ----
        for (op = 4'h4; op <= 4'hB; op = op + 1) begin
            for (k = 0; k < 5; k = k + 1) begin
                check(corners[k], 8'h01, op, "corner as a");
                check(8'h01, corners[k], op, "corner as b");
                check(corners[k], corners[4 - k], op, "corner pair");
                directed_count = directed_count + 3;
            end
            check(8'h7F, 8'h01, op, "0x7F+1 edge");
            check(8'h80, 8'hFF, op, "sign edges");
            directed_count = directed_count + 2;
        end

        // ---- constrained-random phase (R24: >= 10,000 pairs) ----
        rng = 32'h1ACE55D5;   // fixed seed: reproducible run for the report
        for (i = 0; i < 12000; i = i + 1) begin
            rng = xorshift32(rng);
            a   = rng[7:0];
            rng = xorshift32(rng);
            b   = rng[7:0];
            rng = xorshift32(rng);
            op  = 4'h4 + rng[2:0];          // 0x4..0xB
            check(a, b, op, "random");
            random_count = random_count + 1;
        end

        // ---- R25 coverage evidence ----
        covered = 1;
        for (k = 0; k < 5; k = k + 1) begin
            $display("  COVERAGE: corner %02h as a-operand: %0d times, as b-operand: %0d times",
                     corners[k], corner_a[k], corner_b[k]);
            if (corner_a[k] == 0 || corner_b[k] == 0) covered = 0;
        end
        if (!covered) begin
            errors = errors + 1;
            $display("  COVERAGE FAILURE: a corner operand missing from a slot");
        end

        $display("  VECTORS: %0d directed + %0d random = %0d total",
                 directed_count, random_count, directed_count + random_count);
        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
