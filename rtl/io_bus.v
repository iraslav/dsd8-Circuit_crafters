// io_bus.v -- port address decode and the io_ready handshake 
// Owner: member C -- this is YOUR module; you are individually examined
// on it at the oral defence.
// Spec: Section 7. The CPU-facing side of this module (the six signals
// wired to dsd8_cpu) is frozen by Section 7.1's signal table. The
// board/peripheral-facing side below is NOT dictated verbatim by the
// spec excerpts this template was built from -- treat those ports as a
// starting design, confirm them against your own course's Section 5.11
// if one exists, and adjust freely; unlike dsd8_cpu, no external
// testbench binds to io_bus's peripheral-facing ports by name.
//
// What is required (Section 7.1, R19-R21): decode io_port into the
// right peripheral, forward io_rd/io_wr and stall the CPU (by holding
// io_ready low) until the addressed peripheral is ready. Ports 0x00 to
// 0x3F are reserved and behave exactly per Section 7.2's table; reads
// of an unmapped port return 0x00, writes to one are discarded, and no
// port may ever hold io_ready low indefinitely.

module io_bus #(
    parameter SPI_ENABLE = 1'b0
) (
    input  wire        clk,
    input  wire        rst_n,

    // ---- CPU-facing side: matches dsd8_cpu's io_* ports exactly ----
    input  wire [7:0]  io_port,
    input  wire [7:0]  io_wdata,
    output wire [7:0]  io_rdata,
    input  wire        io_rd,
    input  wire        io_wr,
    output wire        io_ready,

    // ---- board-facing side (Section 7.2 standard port map) ----
    input  wire [7:0]  switches,     // port 0x00
    input  wire [4:0]  buttons,      // port 0x01
    output reg  [7:0]  leds,         // port 0x02
    output reg  [7:0]  seg_value,    // port 0x10
    output reg  [7:0]  seg_enable,   // port 0x11

    // ---- forwarded to sim/peripherals.v for UART / timer / SLOW_ECHO ----
    output wire [7:0]  periph_port,
    output wire [7:0]  periph_wdata,
    input  wire [7:0]  periph_rdata,
    output wire        periph_rd,
    output wire        periph_wr,
    input  wire        periph_ready,

    // ---- optional SPI master register interface ----
    output wire [7:0]  spi_port,
    output wire [7:0]  spi_wdata,
    output wire        spi_rd,
    output wire        spi_wr,
    input  wire [7:0]  spi_rdata,
    input  wire        spi_ready
);

    wire request = io_rd | io_wr;
    wire peripheral_read_port = (io_port == 8'h21)
                              || (io_port == 8'h22)
                              || (io_port == 8'h30)
                              || (io_port == 8'h40);
    wire peripheral_write_port = (io_port == 8'h20)
                               || (io_port == 8'h31)
                               || (io_port == 8'h40);
    wire peripheral_request = (io_rd && peripheral_read_port)
                            || (io_wr && peripheral_write_port);
    wire spi_address = SPI_ENABLE
                    && (io_port >= 8'h50) && (io_port <= 8'h53);
    wire spi_request = (io_rd || io_wr) && spi_address;

    assign periph_port  = io_port;
    assign periph_wdata = io_wdata;
    assign periph_rd    = io_rd && peripheral_read_port;
    assign periph_wr    = io_wr && peripheral_write_port;
    assign spi_port     = io_port;
    assign spi_wdata    = io_wdata;
    assign spi_rd       = io_rd && spi_address;
    assign spi_wr       = io_wr && spi_address;

    assign io_ready = request
                    && (spi_request ? spi_ready
                                    : (!peripheral_request || periph_ready));

    assign io_rdata = (io_rd && io_port == 8'h00) ? switches
                    : (io_rd && io_port == 8'h01) ? {3'b000, buttons}
                    : (spi_rd)                    ? spi_rdata
                    : (periph_rd)                 ? periph_rdata
                    :                              8'h00;

    always @(posedge clk) begin
        if (!rst_n) begin
            leds       <= 8'h00;
            seg_value  <= 8'h00;
            seg_enable <= 8'h00;
        end else begin
            if (io_ready && io_wr) begin
                case (io_port)
                    8'h02: leds       <= io_wdata;
                    8'h10: seg_value  <= io_wdata;
                    8'h11: seg_enable <= io_wdata;
                    default: begin
                    end
                endcase
            end
        end
    end

endmodule
