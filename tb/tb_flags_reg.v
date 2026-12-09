`timescale 1ns/1ps

module tb_flags_reg;

    reg clk;
    reg rst_n;
    reg flags_we;
    reg [3:0] flags_in;
    wire [3:0] flags_out;
    integer errors;

    flags_reg dut (
        .clk(clk),
        .rst_n(rst_n),
        .flags_we(flags_we),
        .flags_in(flags_in),
        .flags_out(flags_out)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        flags_we = 1'b0;
        flags_in = 4'b0000;

        @(posedge clk);
        #1;
        if (flags_out !== 4'b0000) errors = errors + 1;

        @(negedge clk);
        rst_n = 1'b1;
        flags_we = 1'b1;
        flags_in = 4'b1011;
        @(posedge clk);
        #1;
        if (flags_out !== 4'b1011) errors = errors + 1;

        @(negedge clk);
        flags_we = 1'b0;
        flags_in = 4'b0100;
        @(posedge clk);
        #1;
        if (flags_out !== 4'b1011) errors = errors + 1;

        @(negedge clk);
        rst_n = 1'b0;
        @(posedge clk);
        #1;
        if (flags_out !== 4'b0000) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
