// dsd8_spi_top.v -- DSD-8 board wrapper with the optional SPI master enabled.

module dsd8_spi_top #(
    parameter IMAGE = "program.hex"
) (
    input  wire       clk,
    input  wire       rst_n,
    input  wire [7:0] switches,
    input  wire [4:0] buttons,
    output wire [7:0] leds,
    output wire [6:0] seg,
    output wire [3:0] an,
    output wire       halted,
    input  wire       spi_miso,
    output wire       spi_sclk,
    output wire       spi_mosi,
    output wire       spi_cs_n
);

    dsd8_system #(
        .IMAGE(IMAGE),
        .SPI_ENABLE(1'b1)
    ) system (
        .clk(clk),
        .rst_n(rst_n),
        .switches(switches),
        .buttons(buttons),
        .leds(leds),
        .seg(seg),
        .an(an),
        .halted(halted),
        .spi_miso(spi_miso),
        .spi_sclk(spi_sclk),
        .spi_mosi(spi_mosi),
        .spi_cs_n(spi_cs_n)
    );

endmodule
