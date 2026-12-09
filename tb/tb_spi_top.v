`timescale 1ns/1ps

module tb_spi_top;

    reg clk, rst_n, spi_miso;
    wire [7:0] leds;
    wire [6:0] seg;
    wire [3:0] an;
    wire halted, spi_sclk, spi_mosi, spi_cs_n;
    integer errors, rise_count, mosi_count, cycles, slave_bit;
    reg [7:0] tx_expected, rx_expected;

    dsd8_spi_top #(
        .IMAGE("tb/spi_integration.hex")
    ) dut (
        .clk(clk),
        .rst_n(rst_n),
        .switches(8'h00),
        .buttons(5'h00),
        .leds(leds),
        .seg(seg),
        .an(an),
        .halted(halted),
        .spi_miso(spi_miso),
        .spi_sclk(spi_sclk),
        .spi_mosi(spi_mosi),
        .spi_cs_n(spi_cs_n)
    );

    always #5 clk = ~clk;

    always @(posedge spi_sclk) begin
        #1;
        if (!spi_cs_n) begin
            rise_count = rise_count + 1;
            if (mosi_count < 8 && spi_mosi !== tx_expected[7-mosi_count])
                errors = errors + 1;
            mosi_count = mosi_count + 1;
        end
    end

    always @(negedge spi_cs_n) begin
        slave_bit = 7;
        spi_miso = rx_expected[7];
    end

    always @(negedge spi_sclk) begin
        if (!spi_cs_n && slave_bit > 0) begin
            slave_bit = slave_bit - 1;
            spi_miso = rx_expected[slave_bit];
        end
    end

    initial begin
        errors = 0;
        rise_count = 0;
        mosi_count = 0;
        cycles = 0;
        slave_bit = 0;
        tx_expected = 8'hA6;
        rx_expected = 8'h3C;
        clk = 1'b0;
        rst_n = 1'b0;
        spi_miso = 1'b0;

        repeat (3) @(negedge clk);
        rst_n = 1'b1;
        while (!halted && cycles < 2000) begin
            @(posedge clk);
            cycles = cycles + 1;
        end
        #2;

        if (!halted || spi_cs_n !== 1'b1 || spi_sclk !== 1'b0)
            errors = errors + 1;
        if (rise_count != 8 || mosi_count != 8)
            errors = errors + 1;
        if (dut.system.cpu.registers.regs[1] !== rx_expected)
            errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
