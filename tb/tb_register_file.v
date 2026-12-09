`timescale 1ns/1ps

module tb_register_file;

    reg clk;
    reg rst_n;
    reg [2:0] ra1, ra2, wa;
    reg [7:0] wd;
    reg we;
    wire [7:0] rd1, rd2;

    integer errors;
    integer i;

    register_file dut (
        .clk(clk),
        .rst_n(rst_n),
        .ra1(ra1),
        .ra2(ra2),
        .rd1(rd1),
        .rd2(rd2),
        .we(we),
        .wa(wa),
        .wd(wd)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        ra1 = 3'd0;
        ra2 = 3'd0;
        wa = 3'd0;
        wd = 8'h00;
        we = 1'b0;

        @(posedge clk);
        #1;
        rst_n = 1'b1;
        for (i = 0; i < 8; i = i + 1) begin
            ra1 = i;
            ra2 = 7 - i;
            #1;
            if (rd1 !== 8'h00 || rd2 !== 8'h00) errors = errors + 1;
        end

        for (i = 0; i < 8; i = i + 1) begin
            @(negedge clk);
            wa = i;
            wd = i + 8'h31;
            we = 1'b1;
            @(posedge clk);
            #1;
            ra1 = i;
            ra2 = i;
            #1;
            if (rd1 !== (i + 8'h31) || rd2 !== (i + 8'h31)) errors = errors + 1;
        end

        @(negedge clk);
        ra1 = 3'd0;
        wa = 3'd0;
        wd = 8'hE1;
        we = 1'b1;
        #1;
        if (rd1 !== 8'h31) errors = errors + 1;
        @(posedge clk);
        #1;
        if (rd1 !== 8'hE1) errors = errors + 1;

        @(negedge clk);
        we = 1'b0;
        wd = 8'h55;
        @(posedge clk);
        #1;
        if (rd1 !== 8'hE1) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
