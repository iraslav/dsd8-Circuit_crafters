// tb_control_unit.v -- self-checking unit testbench for rtl/control_unit.v
// Pattern per tb/README.md. Directed checks of the Section 6.2 control
// table for the single-cycle implementation, plus:
//   - all eight branch conditions, taken AND not-taken
//   - the I/O wait stretch: request held, no state change, no retire
//     while io_ready is low (R19-R20); commit when ready rises
//   - HLT: the HLT instruction itself retires exactly once, then every
//     control output freezes (R22)

`timescale 1ns/1ps

module tb_control_unit;

    reg        clk, rst_n;
    reg  [3:0] opcode;
    reg  [2:0] cond;
    reg  [3:0] flags;         // {Z,N,C,V}
    reg        io_ready;
    wire       pc_en, pc_load, rf_we, mem_we, io_rd, io_wr, flags_we;
    wire [1:0] wb_sel;
    wire       halted, retire;

    integer errors;

    control_unit dut (
        .clk(clk), .rst_n(rst_n),
        .opcode(opcode), .cond(cond), .flags(flags), .io_ready(io_ready),
        .pc_en(pc_en), .pc_load(pc_load), .rf_we(rf_we), .mem_we(mem_we),
        .io_rd(io_rd), .io_wr(io_wr), .flags_we(flags_we),
        .wb_sel(wb_sel), .halted(halted), .retire(retire)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    task check(input [3:0] op, input [2:0] cnd, input [3:0] flg, input rdy,
               input e_pc_en, input e_pc_load, input e_rf_we, input e_mem_we,
               input e_io_rd, input e_flags_we, input [1:0] e_wb_sel, input e_retire,
               input [127:0] label);
        begin
            opcode = op; cond = cnd; flags = flg; io_ready = rdy;
            #1;
            if (pc_en !== e_pc_en || pc_load !== e_pc_load || rf_we !== e_rf_we
                    || mem_we !== e_mem_we || io_rd !== e_io_rd
                    || flags_we !== e_flags_we || wb_sel !== e_wb_sel
                    || retire !== e_retire) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): op=%h pc_en=%b pc_load=%b rf_we=%b mem_we=%b io_rd=%b flags_we=%b wb_sel=%b retire=%b",
                         label, op, pc_en, pc_load, rf_we, mem_we, io_rd, flags_we, wb_sel, retire);
            end
        end
    endtask

    task check_io_wr(input [3:0] op, input rdy, input e_io_wr, input [127:0] label);
        begin
            opcode = op; io_ready = rdy;
            #1;
            if (io_wr !== e_io_wr) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): io_wr=%b expected=%b", label, io_wr, e_io_wr);
            end
        end
    endtask

    initial begin
        errors = 0;
        rst_n = 0; opcode = 0; cond = 0; flags = 0; io_ready = 1;
        repeat (3) @(posedge clk);
        #1;

        // ---- reset state: everything idle (checked while rst_n is low) ----
        check(4'h0, 3'b000, 4'b0000, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b0, "during reset");
        rst_n = 1;
        @(posedge clk); #1;

        // ---- one check per opcode (Section 6.2 control table) ----
        check(4'h0, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "NOP");
        check(4'h1, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b1, 1'b0, 1'b0, 1'b0, 2'b10, 1'b1, "LDI (wb=imm8)");
        check(4'h2, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b1, 1'b0, 1'b0, 1'b0, 2'b01, 1'b1, "LD  (wb=dmem)");
        check(4'h3, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b1, 1'b0, 1'b0, 2'b00, 1'b1, "ST  (mem write)");
        check(4'h4, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b1, 1'b0, 1'b0, 1'b1, 2'b00, 1'b1, "ADD (flags)");
        check(4'hB, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b1, 2'b00, 1'b1, "CMP (flags, no rf_we)");
        check(4'hA, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b1, 1'b0, 1'b0, 1'b1, 2'b00, 1'b1, "SHR (flags)");
        check(4'hC, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "JMP (pc_load)");
        check(4'hF, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "HLT commits once");

        // after the HLT commit above, halted rises: everything freezes
        @(posedge clk); #1;
        check(4'h0, 3'b000, 4'b0000, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b0, "halted freezes NOP");
        check(4'h4, 3'b000, 4'b0000, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b0, "halted freezes ADD");
        if (halted !== 1'b1) begin
            errors = errors + 1;
            $display("  MISMATCH (halted): halted=%b expected=1", halted);
        end
        @(negedge clk); rst_n = 0; @(posedge clk); #1; rst_n = 1;   // re-reset

        // ---- branch matrix: each condition taken and not-taken ----
        // cond -> flag tested: 000 Z, 001 !Z, 010 C, 011 !C, 100 N, 101 !N, 110 V, 111 !V
        // flags layout {Z,N,C,V}
        check(4'hD, 3'b000, 4'b1000, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BEQ Z=1 taken");
        check(4'hD, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BEQ Z=0 not taken");
        check(4'hD, 3'b001, 4'b0000, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BNE Z=0 taken");
        check(4'hD, 3'b001, 4'b1000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BNE Z=1 not taken");
        check(4'hD, 3'b010, 4'b0010, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BCS C=1 taken");
        check(4'hD, 3'b010, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BCS C=0 not taken");
        check(4'hD, 3'b011, 4'b0000, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BCC C=0 taken");
        check(4'hD, 3'b011, 4'b0010, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BCC C=1 not taken");
        check(4'hD, 3'b100, 4'b0100, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BMI N=1 taken");
        check(4'hD, 3'b100, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BMI N=0 not taken");
        check(4'hD, 3'b101, 4'b0000, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BPL N=0 taken");
        check(4'hD, 3'b101, 4'b0100, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BPL N=1 not taken");
        check(4'hD, 3'b110, 4'b0001, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BVS V=1 taken");
        check(4'hD, 3'b110, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BVS V=0 not taken");
        check(4'hD, 3'b111, 4'b0000, 1'b1, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BVC V=0 taken");
        check(4'hD, 3'b111, 4'b0001, 1'b1, 1'b1, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 2'b00, 1'b1, "BVC V=1 not taken");

        // ---- I/O wait stretch (R19-R20) ----
        // ready low: request held, no pc_en/rf_we, no retire. wb_sel stays at
        // its combinational default during the wait -- that is fine, rf_we is
        // 0 so no write-back happens (R19-R21).
        check(4'hE, 3'b000, 4'b0000, 1'b0, 1'b0, 1'b0, 1'b0, 1'b0, 1'b1, 1'b0, 2'b00, 1'b0, "IN wait: request held, no commit");
        check_io_wr(4'hE, 1'b0, 1'b1, "IN wait: io_wr also signals access");
        // ready high: commit
        check(4'hE, 3'b000, 4'b0000, 1'b1, 1'b1, 1'b0, 1'b1, 1'b0, 1'b1, 1'b0, 2'b11, 1'b1, "IN commit when ready");

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
