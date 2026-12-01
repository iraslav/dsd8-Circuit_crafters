// alu.v -- arithmetic, logic, shifts, and the four flag outputs
// Owner: member B -- this is YOUR module; you are individually examined
// on it at the oral defence, and it is the one Section 8.5 (R24-R25)
// requires a constrained-random self-checking testbench for.
// Spec: Section 5.7 and Section 2.3. Purely combinational. Port list
// is FROZEN. `op` is the instruction opcode directly (R15) -- no
// separate ALU-control encoding needed. ADD and SUB share a single
// 9-bit adder (R15, §2.3.1).
// How it works: the decoder supplies `op` and the datapath supplies `a`
// and `b`; this module computes the result and flags as inputs change.
// It stores no state; flags_reg captures the flags when enabled.
//
// Flag semantics (Section 2.3, cross-checked against tools/dsd8sim.py
// and the independent model in tb/tb_alu_example.v):
//   ADD : result = a + b;  C = carry out;  V = signed overflow
//   SUB : result = a - b;  C = 1 means NO borrow (a >= b);  V = signed overflow
//   CMP : same arithmetic and flags as SUB, caller discards the result
//   AND/OR/XOR : result; N and Z only; C and V cleared
//   SHL : result = {a[6:0], 1'b0};  C = old a[7];  V = 0
//   SHR : result = {1'b0, a[7:1]};  C = old a[0];  V = 0  (logical shift)
//   Z = (result == 0), N = result[7] for every operation.

module alu (
    input  wire [7:0] a,
    input  wire [7:0] b,
    input  wire [3:0] op,     // instruction opcode: 0x4 ADD .. 0xB CMP
    output wire [7:0] result,
    output wire       flag_z,
    output wire       flag_n,
    output wire       flag_c,
    output wire       flag_v
);

    // R15 (§2.3.1, §5.7): ONE 9-bit adder computes both ADD and SUB --
    //   ADD       {carry,result} = a +  b + 0
    //   SUB, CMP  {carry,result} = a + ~b + 1
    // C is that carry out, taken directly: C=1 after SUB/CMP means NO borrow.
    wire       do_sub   = (op == 4'h5) || (op == 4'hB);
    wire [7:0] addend_b = do_sub ? ~b : b;
    wire [8:0] sum9     = {1'b0, a} + {1'b0, addend_b} + (do_sub ? 9'h001 : 9'h000);

    reg [7:0] res_r;
    reg       c_r, v_r;

    always @(*) begin
        res_r = 8'h00;
        c_r   = 1'b0;
        v_r   = 1'b0;
        case (op)
            4'h4, 4'h5, 4'hB: begin          // ADD / SUB / CMP: the shared adder
                res_r = sum9[7:0];
                c_r   = sum9[8];
                // ADD: V when same-sign operands produce an other-sign result;
                // SUB: V when opposite-sign operands produce a wrong-sign result.
                v_r   = (a[7] == (do_sub ? ~b[7] : b[7])) && (res_r[7] != a[7]);
            end
            4'h6: res_r = a & b;             // AND
            4'h7: res_r = a | b;             // OR
            4'h8: res_r = a ^ b;             // XOR
            4'h9: begin                      // SHL
                res_r = {a[6:0], 1'b0};
                c_r   = a[7];
            end
            4'hA: begin                      // SHR (logical)
                res_r = {1'b0, a[7:1]};
                c_r   = a[0];
            end
            default: ;                       // unknown opcode: 0x00, flags low
        endcase
    end

    assign result = res_r;
    assign flag_z = (res_r == 8'h00);
    assign flag_n = res_r[7];
    assign flag_c = c_r;
    assign flag_v = v_r;

endmodule
