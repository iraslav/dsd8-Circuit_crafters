// alu.v -- arithmetic, logic, shifts, and the four flag outputs
// Owner: member B -- this is YOUR module; you are individually examined
// on it at the oral defence, and it is the one Section 8.5 (R24-R25)
// requires a constrained-random self-checking testbench for.
// Spec: Section 5.7 and Section 2.3. Purely combinational. Port list
// is FROZEN. `op` is the instruction opcode directly (R15) -- no
// separate ALU-control encoding needed.
//
// Implements the operation and flag definitions from Section 2.3.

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

    reg [7:0] result_r;
    reg       flag_z_r;
    reg       flag_n_r;
    reg       flag_c_r;
    reg       flag_v_r;
    reg [8:0] arithmetic;
    wire      subtract = (op == 4'h5) || (op == 4'hB);

    always @* begin
        result_r  = 8'h00;
        flag_z_r  = 1'b0;
        flag_n_r  = 1'b0;
        flag_c_r  = 1'b0;
        flag_v_r  = 1'b0;
        arithmetic = {1'b0, a} + {1'b0, (b ^ {8{subtract}})} + subtract;

        case (op)
            4'h4: begin
                result_r = arithmetic[7:0];
                flag_c_r = arithmetic[8];
                flag_v_r = (a[7] == b[7]) && (result_r[7] != a[7]);
            end
            4'h5, 4'hB: begin
                result_r = arithmetic[7:0];
                flag_c_r = arithmetic[8];
                flag_v_r = (a[7] != b[7]) && (result_r[7] != a[7]);
            end
            4'h6: result_r = a & b;
            4'h7: result_r = a | b;
            4'h8: result_r = a ^ b;
            4'h9: begin
                result_r = {a[6:0], 1'b0};
                flag_c_r = a[7];
            end
            4'hA: begin
                result_r = {1'b0, a[7:1]};
                flag_c_r = a[0];
            end
            default: begin
                result_r = 8'h00;
            end
        endcase

        flag_z_r = (result_r == 8'h00);
        flag_n_r = result_r[7];
    end

    assign result = result_r;
    assign flag_z = flag_z_r;
    assign flag_n = flag_n_r;
    assign flag_c = flag_c_r;
    assign flag_v = flag_v_r;

endmodule
