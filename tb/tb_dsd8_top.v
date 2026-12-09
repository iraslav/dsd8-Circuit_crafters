`timescale 1ns/1ps

module tb_dsd8_top;

    reg clk, rst_n;
    reg [7:0] switches;
    reg [4:0] buttons;
    wire [7:0] leds;
    wire [6:0] seg;
    wire [3:0] an;
    wire halted;
    integer errors;

    dsd8_top #(
        .IMAGE("tb/system_test.hex")
    ) dut (
        .clk(clk),
        .rst_n(rst_n),
        .switches(switches),
        .buttons(buttons),
        .leds(leds),
        .seg(seg),
        .an(an),
        .halted(halted)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        switches = 8'h00;
        buttons = 5'h00;
        repeat (3) @(negedge clk);
        rst_n = 1'b1;
        wait (halted);
        #1;
        if (leds !== 8'hA5 || dut.system.seg_value !== 8'h3C
                || dut.system.seg_enable !== 8'h03) errors = errors + 1;
        if (an !== 4'b1110 || seg !== 7'b1000110) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
