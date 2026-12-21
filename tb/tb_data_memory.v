`timescale 1ns/1ps

module tb_data_memory;
 
    reg clk;
    reg [7:0] addr;
    reg we;
    reg [7:0] wdata;
    wire [7:0] rdata;

    integer errors;
    integer i;

    data_memory dut (
        .clk(clk),
        .addr(addr),
        .we(we),
        .wdata(wdata),
        .rdata(rdata)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        addr = 8'h00;
        we = 1'b0;
        wdata = 8'h00;
        #1;
        for (i = 0; i < 256; i = i + 1) begin
            addr = i;
            #1;
            if (rdata !== 8'h00) errors = errors + 1;
        end

        @(negedge clk);
        addr = 8'h00;
        wdata = 8'hA5;
        we = 1'b1;
        @(posedge clk);
        #1;
        if (rdata !== 8'hA5) errors = errors + 1;

        @(negedge clk);
        addr = 8'hFF;
        wdata = 8'h5A;
        @(posedge clk);
        #1;
        if (rdata !== 8'h5A) errors = errors + 1;

        @(negedge clk);
        we = 1'b0;
        wdata = 8'h00;
        addr = 8'h00;
        #1;
        if (rdata !== 8'hA5) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
