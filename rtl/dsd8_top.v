// dsd8_top.v -- baseline board wrapper; the frozen port list is preserved.

module dsd8_top #(
    parameter IMAGE = "program.hex"
) (
    input  wire       clk,
    input  wire       rst_n,
    input  wire [7:0] switches,
    input  wire [4:0] buttons,
    output wire [7:0] leds,
    output wire [6:0] seg,
    output wire [3:0] an,
    output wire       halted
);

    dsd8_system #(
        .IMAGE(IMAGE),
        .SPI_ENABLE(1'b0)
    ) system (
        .clk(clk),
        .rst_n(rst_n),
        .switches(switches),
        .buttons(buttons),
        .leds(leds),
        .seg(seg),
        .an(an),
        .halted(halted),
        .spi_miso(1'b0),
        /* verilator lint_off PINCONNECTEMPTY */
        .spi_sclk(),
        .spi_mosi(),
        .spi_cs_n()
        /* verilator lint_on PINCONNECTEMPTY */
    );

endmodule
