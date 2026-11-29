// data_memory.v -- 256 x 8 read/write memory
// Owner: member C -- this is YOUR module; you are individually examined
// on it at the oral defence.
// Spec: Section 5.9. Port list is FROZEN -- note that it has no rst_n
// of its own, unlike every other stateful module in this design.
//
// R16: all 256 bytes shall clear to 0x00 by reset, so a read of a
// never-written location returns 0x00, not X. Test T09 checks this
// deliberately. Because this module has no reset input, the memory
// array is initialised at time 0 (option (a) from the design notes:
// an initial block zeroing every byte). That works in every simulator
// and on FPGA targets whose block RAM honours an initial value, and it
// needs no control_unit involvement -- decision (b) (256 sequenced
// clear writes before the first fetch) was rejected because it costs
// 256 cycles of startup and complicates the FSM for no benefit. This
// choice is recorded in the design-decision record (Section 9.3, item 4).

module data_memory (
    input  wire       clk,
    input  wire [7:0] addr,
    input  wire       we,
    input  wire [7:0] wdata,
    output wire [7:0] rdata     // combinational read
);

    reg [7:0] mem [0:255];
    integer i;

    initial begin : dmem_zero_init
        for (i = 0; i < 256; i = i + 1) begin
            mem[i] = 8'h00;
        end
    end

    always @(posedge clk) begin
        if (we) begin
            mem[addr] <= wdata;
        end
    end

    assign rdata = mem[addr];

endmodule
