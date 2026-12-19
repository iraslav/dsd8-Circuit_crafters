`timescale 1ns/1ps

module tb_instr_memory;

    reg clk;
    reg [8:0] addr;
    wire [15:0] data;
    integer errors;
    integer i;

    instr_memory #(
        .IMAGE("tb/system_test.hex")
    ) dut (
        .clk(clk),
        .addr(addr),
        .data(data)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        addr = 9'h000;
        for (i = 0; i < 7; i = i + 1) begin
            addr = i;
            #1;
            case (i)
                0: if (data !== 16'h12A5) errors = errors + 1;
                1: if (data !== 16'hE302) errors = errors + 1;
                2: if (data !== 16'h143C) errors = errors + 1;
                3: if (data !== 16'hE510) errors = errors + 1;
                4: if (data !== 16'h1603) errors = errors + 1;
                5: if (data !== 16'hE711) errors = errors + 1;
                6: if (data !== 16'hF000) errors = errors + 1;
            endcase
        end

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
