`timescale 1ns/1ps

module tb_prog_counter;

    reg clk;
    reg rst_n;
    reg pc_en;
    reg pc_load;
    reg [8:0] branch_addr;
    wire [8:0] pc;
    integer errors;

    prog_counter dut (
        .clk(clk),
        .rst_n(rst_n),
        .pc_en(pc_en),
        .pc_load(pc_load),
        .branch_addr(branch_addr),
        .pc(pc)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        pc_en = 1'b0;
        pc_load = 1'b0;
        branch_addr = 9'h000;

        @(posedge clk);
        #1;
        if (pc !== 9'h000) errors = errors + 1;

        @(negedge clk);
        rst_n = 1'b1;
        pc_en = 1'b1;
        @(posedge clk);
        #1;
        if (pc !== 9'h001) errors = errors + 1;

        @(negedge clk);
        pc_en = 1'b0;
        @(posedge clk);
        #1;
        if (pc !== 9'h001) errors = errors + 1;

        @(negedge clk);
        pc_en = 1'b1;
        pc_load = 1'b1;
        branch_addr = 9'h1FF;
        @(posedge clk);
        #1;
        if (pc !== 9'h1FF) errors = errors + 1;

        @(negedge clk);
        pc_load = 1'b0;
        @(posedge clk);
        #1;
        if (pc !== 9'h000) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
