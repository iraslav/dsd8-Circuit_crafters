`timescale 1ns/1ps

module tb_io_bus; 

    reg clk, rst_n;
    reg [7:0] io_port, io_wdata, switches;
    reg [4:0] buttons;
    reg io_rd, io_wr;
    reg [7:0] periph_rdata;
    reg periph_ready;
    wire [7:0] io_rdata, leds, seg_value, seg_enable;
    wire io_ready;
    wire [7:0] periph_port, periph_wdata;
    wire periph_rd, periph_wr;
    wire [7:0] spi_port, spi_wdata;
    wire spi_rd, spi_wr;
    integer errors;

    io_bus dut (
        .clk(clk),
        .rst_n(rst_n),
        .io_port(io_port),
        .io_wdata(io_wdata),
        .io_rdata(io_rdata),
        .io_rd(io_rd),
        .io_wr(io_wr),
        .io_ready(io_ready),
        .switches(switches),
        .buttons(buttons),
        .leds(leds),
        .seg_value(seg_value),
        .seg_enable(seg_enable),
        .periph_port(periph_port),
        .periph_wdata(periph_wdata),
        .periph_rdata(periph_rdata),
        .periph_rd(periph_rd),
        .periph_wr(periph_wr),
        .periph_ready(periph_ready),
        .spi_port(spi_port),
        .spi_wdata(spi_wdata),
        .spi_rd(spi_rd),
        .spi_wr(spi_wr),
        .spi_rdata(8'h00),
        .spi_ready(1'b1)
    );

    always #5 clk = ~clk;

    initial begin
        errors = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        io_port = 8'h00;
        io_wdata = 8'h00;
        switches = 8'hA5;
        buttons = 5'b10101;
        io_rd = 1'b0;
        io_wr = 1'b0;
        periph_rdata = 8'h00;
        periph_ready = 1'b0;

        @(posedge clk);
        #1;
        if (leds !== 8'h00 || seg_value !== 8'h00 || seg_enable !== 8'h00)
            errors = errors + 1;
        rst_n = 1'b1;

        io_port = 8'h00;
        io_rd = 1'b1;
        #1;
        if (!io_ready || io_rdata !== 8'hA5 || periph_rd || periph_wr)
            errors = errors + 1;

        io_port = 8'h01;
        #1;
        if (!io_ready || io_rdata !== {3'b000, 5'b10101}) errors = errors + 1;

        io_rd = 1'b0;
        io_port = 8'h02;
        io_wdata = 8'h5A;
        io_wr = 1'b1;
        #1;
        if (!io_ready) errors = errors + 1;
        @(posedge clk);
        #1;
        if (leds !== 8'h5A) errors = errors + 1;

        io_wr = 1'b0;
        io_rd = 1'b1;
        io_port = 8'h7F;
        #1;
        if (!io_ready || io_rdata !== 8'h00) errors = errors + 1;

        io_port = 8'h52;
        #1;
        if (!io_ready || io_rdata !== 8'h00 || spi_wr)
            errors = errors + 1;

        io_port = 8'h40;
        periph_rdata = 8'hC3;
        periph_ready = 1'b0;
        #1;
        if (io_ready || !periph_rd || periph_port !== 8'h40)
            errors = errors + 1;
        periph_ready = 1'b1;
        #1;
        if (!io_ready || io_rdata !== 8'hC3) errors = errors + 1;

        io_rd = 1'b0;
        io_wr = 1'b1;
        io_wdata = 8'h96;
        #1;
        if (!io_ready || !periph_wr || periph_wdata !== 8'h96)
            errors = errors + 1;

        io_wr = 1'b0;
        #1;
        if (io_ready) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
