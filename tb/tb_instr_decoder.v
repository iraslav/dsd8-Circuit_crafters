// tb_instr_decoder.v -- self-checking unit testbench for rtl/instr_decoder.v
// Pattern per tb/README.md: apply hand-computed instruction words, compare
// every field output against the values derived from Appendix A's encoding,
// count mismatches, print exactly one verdict line.
//
// The vector table below is hand-assembled from Appendix A's field map
// (opcode[15:12] rd[11:9] rs1[8:6] rs2[5:3] imm8[7:0] addr9[8:0]
//  cond[11:9] port[7:0] io_dir[8]) -- it is an independent statement of
// the encoding, not a copy of the RTL. The overlapping fields (rd==cond,
// imm8==port, io_dir==addr9[8]) are exercised deliberately.

`timescale 1ns/1ps

module tb_instr_decoder;

    reg  [15:0] instr;
    wire [3:0]  opcode;
    wire [2:0]  rd, rs1, rs2, cond;
    wire [7:0]  imm8, port;
    wire [8:0]  addr9;
    wire        io_dir;

    integer errors;
    integer i;

    instr_decoder dut (
        .instr(instr),
        .opcode(opcode), .rd(rd), .rs1(rs1), .rs2(rs2),
        .imm8(imm8), .addr9(addr9), .cond(cond),
        .port(port), .io_dir(io_dir)
    );

    task check(input [15:0] w,
               input [3:0] e_op, input [2:0] e_rd, input [2:0] e_rs1,
               input [2:0] e_rs2, input [7:0] e_imm, input [8:0] e_addr,
               input [2:0] e_cond, input [7:0] e_port, input e_dir,
               input [127:0] label);
        begin
            instr = w;
            #1;
            if (opcode !== e_op || rd !== e_rd || rs1 !== e_rs1 || rs2 !== e_rs2
                    || imm8 !== e_imm || addr9 !== e_addr || cond !== e_cond
                    || port !== e_port || io_dir !== e_dir) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): word=%04h -> op=%h rd=%h rs1=%h rs2=%h imm=%02h addr=%03h cond=%h port=%02h dir=%b",
                         label, w, opcode, rd, rs1, rs2, imm8, addr9, cond, port, io_dir);
            end
        end
    endtask

    initial begin
        errors = 0;

        check(16'h0000, 4'h0, 3'h0, 3'h0, 3'h0, 8'h00, 9'h000, 3'h0, 8'h00, 1'b0, "NOP");
        check(16'h12B7, 4'h1, 3'h1, 3'h2, 3'h6, 8'hB7, 9'h0B7, 3'h1, 8'hB7, 1'b0, "LDI R1,0xB7");
        check(16'h2B00, 4'h2, 3'h5, 3'h4, 3'h0, 8'h00, 9'h100, 3'h5, 8'h00, 1'b1, "LD  (addr9 bit8 overlap)");
        check(16'h3700, 4'h3, 3'h3, 3'h4, 3'h0, 8'h00, 9'h100, 3'h3, 8'h00, 1'b1, "ST   (rs2 field = source reg)");
        check(16'h4650, 4'h4, 3'h3, 3'h1, 3'h2, 8'h50, 9'h050, 3'h3, 8'h50, 1'b0, "ADD R3,R1,R2");
        check(16'hB0A8, 4'hB, 3'h0, 3'h2, 3'h5, 8'hA8, 9'h0A8, 3'h0, 8'hA8, 1'b0, "CMP R2,R5 (rd==cond overlap)");
        check(16'hC123, 4'hC, 3'h0, 3'h4, 3'h4, 8'h23, 9'h123, 3'h0, 8'h23, 1'b1, "JMP 0x123");
        check(16'hD204, 4'hD, 3'h1, 3'h0, 3'h0, 8'h04, 9'h204, 3'h1, 8'h04, 1'b0, "BNE 0x204");
        check(16'hE800, 4'hE, 3'h4, 3'h0, 3'h0, 8'h00, 9'h000, 3'h4, 8'h00, 1'b0, "IN R4,0x00 (dir=0)");
        check(16'hEB10, 4'hE, 3'h5, 3'h4, 3'h2, 8'h10, 9'h110, 3'h5, 8'h10, 1'b1, "OUT 0x10,R5 (dir=1)");
        check(16'hF000, 4'hF, 3'h0, 3'h0, 3'h0, 8'h00, 9'h000, 3'h0, 8'h00, 1'b0, "HLT");

        // sweep: every field position gets a 1 somewhere across the vectors
        for (i = 0; i < 16; i = i + 1) begin
            check({i[3:0], 12'hFFF}, i[3:0], 3'h7, 3'h7, 3'h7, 8'hFF, 9'h1FF, 3'h7, 8'hFF, 1'b1, "all-ones fields");
        end

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
