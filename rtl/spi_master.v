// spi_master.v -- memory-mapped, single-slave SPI mode-0 master

module spi_master (
    input  wire       clk,
    input  wire       rst_n,
    input  wire [7:0] io_port,
    input  wire [7:0] io_wdata,
    input  wire       io_rd,
    input  wire       io_wr,
    output wire [7:0] io_rdata,
    output wire       io_ready,
    input  wire       spi_miso,
    output reg        spi_sclk,
    output reg        spi_mosi,
    output reg        spi_cs_n
);

    localparam [7:0] PORT_DIV    = 8'h50;
    localparam [7:0] PORT_STATUS = 8'h51;
    localparam [7:0] PORT_TX     = 8'h52;
    localparam [7:0] PORT_RX     = 8'h53;

    wire request = io_rd | io_wr;
    wire busy;
    wire rx_valid;
    wire [7:0] rx_data;
    wire [7:0] divider;
    reg [7:0] divider_r;
    reg [7:0] divider_count;
    reg [6:0] tx_shift;
    reg [7:0] rx_shift;
    reg [7:0] rx_data_r;
    reg [2:0] bit_count;
    reg busy_r;
    reg rx_valid_r;

    assign busy = busy_r;
    assign rx_valid = rx_valid_r;
    assign rx_data = rx_data_r;
    assign divider = divider_r;

    // Wait only for a transfer that can finish on its own. Waiting for software
    // to consume RX here would deadlock a CPU already stalled in OUT.
    assign io_ready = request
                    && (!(io_wr && (io_port == PORT_TX || io_port == PORT_DIV)) || !busy);

    assign io_rdata = (io_port == PORT_DIV) ? divider
                    : (io_port == PORT_STATUS) ? {6'b000000, rx_valid, busy}
                    : (io_port == PORT_RX && rx_valid) ? rx_data
                    : 8'h00;

    always @(posedge clk) begin
        if (!rst_n) begin
            divider_r     <= 8'h00;
            divider_count <= 8'h00;
            tx_shift      <= 7'h00;
            rx_shift      <= 8'h00;
            rx_data_r     <= 8'h00;
            bit_count     <= 3'h0;
            busy_r        <= 1'b0;
            rx_valid_r    <= 1'b0;
            spi_sclk      <= 1'b0;
            spi_mosi      <= 1'b0;
            spi_cs_n      <= 1'b1;
        end else if (io_wr && io_port == PORT_DIV && io_ready) begin
            divider_r <= io_wdata;
        end else if (io_wr && io_port == PORT_TX && io_ready) begin
            tx_shift      <= io_wdata[6:0];
            rx_shift      <= 8'h00;
            rx_valid_r    <= 1'b0; // Starting a frame discards any unread byte.
            bit_count     <= 3'h0;
            divider_count <= divider;
            busy_r        <= 1'b1;
            spi_sclk      <= 1'b0;
            spi_mosi      <= io_wdata[7];
            spi_cs_n      <= 1'b0;
        end else if (busy) begin
            if (divider_count != 8'h00) begin
                divider_count <= divider_count - 8'h01;
            end else begin
                divider_count <= divider;
                if (!spi_sclk) begin
                    spi_sclk <= 1'b1;
                    rx_shift <= {rx_shift[6:0], spi_miso};
                end else begin
                    spi_sclk <= 1'b0;
                    if (bit_count == 3'd7) begin
                        busy_r     <= 1'b0;
                        rx_valid_r <= 1'b1;
                        rx_data_r  <= rx_shift;
                        spi_mosi   <= 1'b0;
                        spi_cs_n   <= 1'b1;
                    end else begin
                        bit_count <= bit_count + 3'd1;
                        tx_shift  <= {tx_shift[5:0], 1'b0};
                        spi_mosi  <= tx_shift[6];
                    end
                end
            end
        end else if (io_rd && io_port == PORT_RX && io_ready && rx_valid) begin
            rx_valid_r <= 1'b0;
        end
    end

endmodule
