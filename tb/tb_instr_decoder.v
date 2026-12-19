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
        .opcode(opcode),
        .rd(rd),
        .rs1(rs1),
        .rs2(rs2),
        .imm8(imm8),
        .addr9(addr9),
        .cond(cond),
        .port(port),
        .io_dir(io_dir)
    );

    initial begin
        errors = 0;
        instr = 16'h0000;
        for (i = 0; i < 65536; i = i + 1) begin
            instr = i;
            #1;
            if (opcode !== instr[15:12] || rd !== instr[11:9]
                    || rs1 !== instr[8:6] || rs2 !== instr[5:3]
                    || imm8 !== instr[7:0] || addr9 !== instr[8:0]
                    || cond !== instr[11:9] || port !== instr[7:0]
                    || io_dir !== instr[8]) begin
                errors = errors + 1;
            end
        end

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
