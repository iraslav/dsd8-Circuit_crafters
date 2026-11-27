// tb_register_file.v -- self-checking unit testbench for rtl/register_file.v
// Pattern per tb/README.md. Covers (R14, Section 5.6):
//   - all eight registers read 0x00 after reset
//   - combinational reads of written values
//   - read-during-write of the SAME register returns the OLD value on the
//     read ports in that cycle, the new value from the next cycle (R14)
//   - both read ports independent
//   - R0 is an ordinary writable register (not constant-zero)

`timescale 1ns/1ps

module tb_register_file;

    reg        clk, rst_n, we;
    reg  [2:0] ra1, ra2, wa;
    reg  [7:0] wd;
    wire [7:0] rd1, rd2;

    integer errors;
    integer i;

    register_file dut (
        .clk(clk), .rst_n(rst_n),
        .ra1(ra1), .ra2(ra2), .rd1(rd1), .rd2(rd2),
        .we(we), .wa(wa), .wd(wd)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    task expect8(input [7:0] v1, input [7:0] v2, input [127:0] label);
        begin
            if (rd1 !== v1 || rd2 !== v2) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): rd1=%02h rd2=%02h expected rd1=%02h rd2=%02h",
                         label, rd1, rd2, v1, v2);
            end
        end
    endtask

    initial begin
        errors = 0;
        rst_n = 0; we = 0; ra1 = 0; ra2 = 0; wa = 0; wd = 8'h00;
        repeat (3) @(posedge clk);
        #1;
        rst_n = 1;

        // 1. all registers zero after reset
        for (i = 0; i < 8; i = i + 1) begin
            ra1 = i[2:0]; ra2 = 7 - i[2:0];
            #1;
            expect8(8'h00, 8'h00, "post-reset zeros");
        end

        // 2. write R3=0xAB, combinational read-back next cycle
        @(negedge clk); we = 1; wa = 3'd3; wd = 8'hAB; ra1 = 3'd3; ra2 = 3'd5;
        @(posedge clk); #1;
        expect8(8'hAB, 8'h00, "write R3");

        // 3. R14 read-during-write: we=1 wa=3 wd=0xCD while reading R3.
        //    DURING this cycle rd1 must still show the OLD value 0xAB;
        //    the write lands at the edge, so the next cycle shows 0xCD.
        @(negedge clk); we = 1; wa = 3'd3; wd = 8'hCD; ra1 = 3'd3;
        #1; expect8(8'hAB, 8'h00, "old value during write");
        @(posedge clk); #1;
        expect8(8'hCD, 8'h00, "new value after edge");

        // 4. two ports independent (different registers at once)
        @(negedge clk); we = 1; wa = 3'd5; wd = 8'h5A;
        @(posedge clk); #1;
        ra1 = 3'd3; ra2 = 3'd5;
        #1; expect8(8'hCD, 8'h5A, "two ports");

        // 5. R0 ordinary writable register
        @(negedge clk); we = 1; wa = 3'd0; wd = 8'h11;
        @(posedge clk); #1;
        ra1 = 3'd0; #1; expect8(8'h11, 8'h5A, "R0 writable");

        // 6. write disabled: we=0 does not corrupt
        @(negedge clk); we = 0; wa = 3'd3; wd = 8'hFF;
        @(posedge clk); #1;
        ra1 = 3'd3; #1; expect8(8'hCD, 8'h5A, "we=0 no write");

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
