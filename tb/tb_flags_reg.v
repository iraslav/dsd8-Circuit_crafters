// tb_flags_reg.v -- self-checking unit testbench for rtl/flags_reg.v
// Pattern per tb/README.md. Covers (Section 5.8):
//   - reset state Z=N=C=V=0 (R6)
//   - update only when flags_we is high
//   - hold when flags_we is low (LD/LDI/branches/IO leave flags unchanged)
//   - all four bits independently

`timescale 1ns/1ps

module tb_flags_reg;

    reg        clk, rst_n, flags_we;
    reg  [3:0] flags_in;      // {Z,N,C,V}
    wire [3:0] flags_out;

    integer errors;

    flags_reg dut (
        .clk(clk), .rst_n(rst_n),
        .flags_we(flags_we), .flags_in(flags_in), .flags_out(flags_out)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    task expect(input [3:0] v, input [127:0] label);
        begin
            if (flags_out !== v) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): flags=%b expected=%b", label, flags_out, v);
            end
        end
    endtask

    initial begin
        errors = 0;
        rst_n = 0; flags_we = 0; flags_in = 4'b0000;
        repeat (3) @(posedge clk);
        #1;
        rst_n = 1;
        expect(4'b0000, "reset state");

        // write {Z,N,C,V}=0100 (C set, e.g. after SUB a,b with a>=b)
        @(negedge clk); flags_we = 1; flags_in = 4'b0100;
        @(posedge clk); #1;
        expect(4'b0100, "load 0100");

        // flags_we low: input changes are ignored (e.g. LD does not set flags)
        @(negedge clk); flags_we = 0; flags_in = 4'b1011;
        @(posedge clk); #1;
        expect(4'b0100, "held while we=0");

        // update again: all four bits, including the bits that were 1 before
        @(negedge clk); flags_we = 1; flags_in = 4'b1011;
        @(posedge clk); #1;
        expect(4'b1011, "load 1011");

        // back to all-zero result (Z set after CMP equal)
        @(negedge clk); flags_we = 1; flags_in = 4'b1000;
        @(posedge clk); #1;
        expect(4'b1000, "load 1000");

        // we=1 but no edge yet: output still old
        @(negedge clk); flags_in = 4'b0110; #1;
        expect(4'b1000, "no update before edge");

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
