`timescale 1ns/1ps

module tb_spi_master;

    reg clk, rst_n;
    reg [7:0] io_port, io_wdata;
    reg io_rd, io_wr, spi_miso;
    wire [7:0] io_rdata;
    wire io_ready, spi_sclk, spi_mosi, spi_cs_n;
    integer errors, cycle_count, rise_count, fall_count, mosi_count;
    integer last_edge_cycle, edge_interval;
    integer i;
    reg started;
    reg [7:0] tx_expected, rx_expected;
    integer slave_bit;

    spi_master dut (
        .clk(clk),
        .rst_n(rst_n),
        .io_port(io_port),
        .io_wdata(io_wdata),
        .io_rd(io_rd),
        .io_wr(io_wr),
        .io_rdata(io_rdata),
        .io_ready(io_ready),
        .spi_miso(spi_miso),
        .spi_sclk(spi_sclk),
        .spi_mosi(spi_mosi),
        .spi_cs_n(spi_cs_n)
    );

    always #5 clk = ~clk;

    always @(posedge clk) cycle_count = cycle_count + 1;

    always @(posedge spi_sclk) begin
        #1;
        if (started) begin
            rise_count = rise_count + 1;
            if (mosi_count < 8 && spi_mosi !== tx_expected[7-mosi_count])
                begin
                    $display("MOSI bit %0d mismatch: got %b", mosi_count, spi_mosi);
                    errors = errors + 1;
                end
            mosi_count = mosi_count + 1;
        end
    end

    always @(negedge spi_sclk) begin
        if (started) fall_count = fall_count + 1;
    end

    always @(spi_sclk) begin
        #1;
        if (started) begin
            if (last_edge_cycle >= 0) begin
                edge_interval = cycle_count - last_edge_cycle;
                if (edge_interval != 3) begin
                    $display("SCLK interval mismatch: %0d", edge_interval);
                    errors = errors + 1;
                end
            end
            last_edge_cycle = cycle_count;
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

    task write_port;
        input [7:0] address;
        input [7:0] value;
        begin
            @(negedge clk);
            io_port = address;
            io_wdata = value;
            io_wr = 1'b1;
            io_rd = 1'b0;
            #1;
            if (!io_ready) begin
                $display("write_port not ready at %02x", address);
                errors = errors + 1;
            end
            @(posedge clk);
            #1;
            @(negedge clk);
            io_wr = 1'b0;
        end
    endtask

    initial begin
        errors = 0;
        cycle_count = 0;
        rise_count = 0;
        fall_count = 0;
        mosi_count = 0;
        last_edge_cycle = -1;
        edge_interval = 0;
        started = 1'b0;
        tx_expected = 8'hA6;
        rx_expected = 8'h3C;
        slave_bit = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        io_port = 8'h00;
        io_wdata = 8'h00;
        io_rd = 1'b0;
        io_wr = 1'b0;
        spi_miso = 1'b0;

        repeat (3) @(negedge clk);
        rst_n = 1'b1;
        #1;
        if (spi_sclk !== 1'b0 || spi_mosi !== 1'b0 || spi_cs_n !== 1'b1) begin
            $display("reset pin check failed");
            errors = errors + 1;
        end

        write_port(8'h50, 8'h02);
        io_port = 8'h50;
        if (io_rdata !== 8'h02) begin
            $display("divider read mismatch: %02x", io_rdata);
            errors = errors + 1;
        end

        started = 1'b1;
        write_port(8'h52, tx_expected);

        io_port = 8'h51;
        io_rd = 1'b1;
        #1;
        if (io_rdata !== 8'h01) begin
            $display("busy status mismatch: %02x", io_rdata);
            errors = errors + 1;
        end
        io_rd = 1'b0;

        @(negedge clk);
        io_port = 8'h52;
        io_wdata = 8'h55;
        io_wr = 1'b1;
        repeat (2) begin
            @(posedge clk);
            #1;
            if (io_ready !== 1'b0 || io_port !== 8'h52 || io_wdata !== 8'h55) begin
                $display("busy TX stall check failed");
                errors = errors + 1;
            end
        end
        @(negedge clk);
        io_wr = 1'b0;

        for (i = 0; i < 200 && spi_cs_n == 1'b0; i = i + 1)
            @(posedge clk);
        #2;
        if (spi_cs_n !== 1'b1 || spi_sclk !== 1'b0) begin
            $display("transfer completion pins failed");
            errors = errors + 1;
        end
        if (rise_count != 8 || fall_count != 8 || mosi_count != 8) begin
            $display("edge count mismatch");
            errors = errors + 1;
        end
        if (last_edge_cycle < 0 || edge_interval != 3) begin
            $display("final edge interval check failed");
            errors = errors + 1;
        end

        io_port = 8'h51;
        io_rd = 1'b1;
        #1;
        if (io_rdata !== 8'h02) begin
            $display("RX-valid status mismatch: %02x", io_rdata);
            errors = errors + 1;
        end
        io_rd = 1'b0;

        // A new TX must not wait for the CPU to read the previous reply.
        started = 1'b0;
        rx_expected = 8'hE1;
        write_port(8'h52, 8'h55);

        io_port = 8'h51;
        io_rd = 1'b1;
        #1;
        if (io_rdata !== 8'h01) begin
            $display("Previous RX-valid was not cleared by a new TX");
            errors = errors + 1;
        end
        io_rd = 1'b0;
        for (i = 0; i < 200 && !spi_cs_n; i = i + 1)
            @(negedge clk);
        if (!spi_cs_n) $fatal(1, "Second SPI frame did not complete");

        io_port = 8'h53;
        io_rd = 1'b1;
        #1;
        if (io_rdata !== rx_expected || io_ready !== 1'b1) begin
            $display("RX data/readiness mismatch: %02x/%b", io_rdata, io_ready);
            errors = errors + 1;
        end
        @(posedge clk);
        #1;
        io_rd = 1'b0;
        io_port = 8'h51;
        #1;
        if (io_rdata !== 8'h00) begin
            $display("RX clear check failed: %02x", io_rdata);
            errors = errors + 1;
        end

        io_port = 8'h52;
        io_wdata = 8'h55;
        io_wr = 1'b1;
        #1;
        if (io_ready !== 1'b1) begin
            $display("TX not ready after reading RX");
            errors = errors + 1;
        end
        @(posedge clk);
        @(negedge clk);
        io_wr = 1'b0;

        // Reset while SCLK is high, with an active frame.
        repeat (3) @(negedge clk);
        if (spi_sclk !== 1'b1 || spi_cs_n !== 1'b0)
            $fatal(1, "Expected active SPI frame before reset");
        rst_n = 1'b0;
        @(negedge clk);
        io_port = 8'h51;
        io_rd = 1'b1;
        #1;
        if ({spi_cs_n, spi_sclk, spi_mosi} !== 3'b100 || io_rdata !== 8'h00)
            $fatal(1, "Reset did not abort frame or clear status");
        io_port = 8'h50;
        #1;
        if (io_rdata !== 8'h00)
            $fatal(1, "Reset did not restore SPI divider");
        io_rd = 1'b0;

        if (errors == 0) $display("TESTBENCH: PASS");
        else begin
            $display("SPI diagnostics: rises=%0d falls=%0d MOSI=%0d interval=%0d RX=%02x",
                     rise_count, fall_count, mosi_count, edge_interval, dut.rx_data);
            $display("TESTBENCH: FAIL (%0d errors)", errors);
        end
        $finish;
    end

endmodule
