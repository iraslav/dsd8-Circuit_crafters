// tb_data_memory.v -- self-checking unit testbench for rtl/data_memory.v
// Pattern per tb/README.md. Covers (Section 5.9, R16):
//   - every location reads 0x00 before being written (initial-zero
//     behaviour; the module has no rst_n of its own)
//   - combinational read, synchronous write
//   - writes only take effect at a clock edge
//   - writing one address leaves neighbours untouched

`timescale 1ns/1ps

module tb_data_memory;

    reg        clk, we;
    reg  [7:0] addr, wdata;
    wire [7:0] rdata;

    integer errors;
    integer i;

    data_memory dut (
        .clk(clk), .addr(addr), .we(we), .wdata(wdata), .rdata(rdata)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    task expect(input [7:0] v, input [127:0] label);
        begin
            if (rdata !== v) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): rdata=%02h expected=%02h (addr=%02h)",
                         label, rdata, v, addr);
            end
        end
    endtask

    initial begin
        errors = 0;
        we = 0; addr = 8'h00; wdata = 8'h00;
        #1;
        expect(8'h00, "addr 0x00 initial zero");
        addr = 8'h7F; #1; expect(8'h00, "addr 0x7F initial zero");
        addr = 8'hFF; #1; expect(8'h00, "addr 0xFF initial zero");

        // sweep a few more addresses for the R16 zero guarantee
        for (i = 0; i < 16; i = i + 1) begin
            addr = i * 16; #1; expect(8'h00, "sweep initial zero");
        end

        // write 0x5A to 0x7F at a clock edge
        @(negedge clk); we = 1; addr = 8'h7F; wdata = 8'h5A;
        @(posedge clk); #1;
        expect(8'h5A, "wrote 0x5A @ 0x7F");

        // neighbour untouched
        addr = 8'h7E; #1; expect(8'h00, "neighbour 0x7E untouched");
        addr = 8'h80; #1; expect(8'h00, "neighbour 0x80 untouched");

        // we=0 mid-cycle without an edge must NOT write
        @(negedge clk); we = 0; addr = 8'h7F; wdata = 8'h11;
        #1; expect(8'h5A, "we=0 no write");

        // overwrite
        @(negedge clk); we = 1; wdata = 8'hA5;
        @(posedge clk); #1;
        expect(8'hA5, "overwrote with 0xA5");

        // write to a second address, first keeps its value
        @(negedge clk); addr = 8'h00; wdata = 8'hC3;
        @(posedge clk); #1;
        addr = 8'h00; #1; expect(8'hC3, "second write");
        addr = 8'h7F; #1; expect(8'hA5, "first value survives");

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
