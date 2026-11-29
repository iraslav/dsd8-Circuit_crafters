// tb_io_bus.v -- self-checking unit testbench for rtl/io_bus.v
// Pattern per tb/README.md. Covers (Section 7.1, R19-R21 / Section 7.2):
//   - board port decode: switches 0x00, buttons 0x01 (zero-extended),
//     reserved board ports read 0x00
//   - board write decode: LEDs 0x02, seg_value 0x10, seg_enable 0x11,
//     reserved writes discarded
//   - peripheral forwarding for ports >= 0x20 (port/data/rd/wr/ready)
//   - handshake: io_ready follows periph_ready for peripheral ports and
//     is always 1 for board ports, so nothing can hang the CPU

`timescale 1ns/1ps

module tb_io_bus;

    reg        clk, rst_n;
    reg  [7:0] io_port, io_wdata;
    reg        io_rd, io_wr;
    reg  [7:0] switches;
    reg  [4:0] buttons;
    reg  [7:0] periph_rdata;
    reg        periph_ready;
    wire [7:0] io_rdata;
    wire       io_ready;
    wire [7:0] leds, seg_value, seg_enable;
    wire [7:0] periph_port, periph_wdata;
    wire       periph_rd, periph_wr;

    integer errors;

    io_bus dut (
        .clk(clk), .rst_n(rst_n),
        .io_port(io_port), .io_wdata(io_wdata), .io_rdata(io_rdata),
        .io_rd(io_rd), .io_wr(io_wr), .io_ready(io_ready),
        .switches(switches), .buttons(buttons),
        .leds(leds), .seg_value(seg_value), .seg_enable(seg_enable),
        .periph_port(periph_port), .periph_wdata(periph_wdata),
        .periph_rdata(periph_rdata), .periph_rd(periph_rd),
        .periph_wr(periph_wr), .periph_ready(periph_ready)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    task rd_check(input [7:0] p, input [7:0] e_data, input e_ready,
                  input e_periph_rd, input [127:0] label);
        begin
            io_rd = 1; io_wr = 0; io_port = p;
            #1;
            if (io_rdata !== e_data || io_ready !== e_ready
                    || periph_rd !== e_periph_rd) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): port=%02h rdata=%02h ready=%b periph_rd=%b",
                         label, p, io_rdata, io_ready, periph_rd);
            end
            io_rd = 0;
        end
    endtask

    task wr_check(input [7:0] p, input [7:0] v, input [7:0] e_leds,
                  input [7:0] e_segval, input [7:0] e_segen,
                  input e_periph_wr, input [127:0] label);
        begin
            @(negedge clk);
            io_wr = 1; io_rd = 0; io_port = p; io_wdata = v;
            @(posedge clk);
            #1;
            io_wr = 0;
            if (leds !== e_leds || seg_value !== e_segval
                    || seg_enable !== e_segen || periph_wr !== e_periph_wr) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): port=%02h leds=%02h seg_val=%02h seg_en=%02h periph_wr=%b",
                         label, p, leds, seg_value, seg_enable, periph_wr);
            end
        end
    endtask

    initial begin
        errors = 0;
        rst_n = 0; io_port = 0; io_wdata = 0; io_rd = 0; io_wr = 0;
        switches = 8'hA7; buttons = 5'b10110; periph_rdata = 8'h42; periph_ready = 1;
        repeat (3) @(posedge clk);
        #1;
        rst_n = 1;

        // ---- reads ----
        rd_check(8'h00, 8'hA7, 1'b1, 1'b0, "read switches");
        rd_check(8'h01, 8'h16, 1'b1, 1'b0, "read buttons (zero-extended)");
        rd_check(8'h05, 8'h00, 1'b1, 1'b0, "reserved board port reads 0");
        rd_check(8'h1F, 8'h00, 1'b1, 1'b0, "top reserved board port");
        rd_check(8'h30, 8'h42, 1'b1, 1'b1, "periph read forwarded");
        rd_check(8'h7F, 8'h42, 1'b1, 1'b1, "unmapped periph still forwarded");

        // ---- handshake: peripheral stall ----
        io_rd = 1; io_wr = 0; io_port = 8'h40; periph_ready = 0;
        #1;
        if (io_ready !== 1'b0 || periph_rd !== 1'b1) begin
            errors = errors + 1;
            $display("  MISMATCH (stall): io_ready=%b periph_rd=%b", io_ready, periph_rd);
        end
        periph_ready = 1;
        #1;
        if (io_ready !== 1'b1) begin
            errors = errors + 1;
            $display("  MISMATCH (release): io_ready=%b expected=1", io_ready);
        end
        io_rd = 0;

        // ---- idle: io_ready never blocks when there is no request ----
        io_rd = 0; io_wr = 0; io_port = 8'h40; periph_ready = 0;
        #1;
        if (io_ready !== 1'b1) begin
            errors = errors + 1;
            $display("  MISMATCH (idle): io_ready=%b expected=1", io_ready);
        end

        // ---- writes ----
        wr_check(8'h02, 8'h55, 8'h55, 8'h00, 8'h00, 1'b0, "LEDs 0x55");
        wr_check(8'h10, 8'h0F, 8'h55, 8'h0F, 8'h00, 1'b0, "seg_value 0x0F");
        wr_check(8'h11, 8'h03, 8'h55, 8'h0F, 8'h03, 1'b0, "seg_enable 0x03");
        wr_check(8'h05, 8'hFF, 8'h55, 8'h0F, 8'h03, 1'b0, "reserved write discarded");
        wr_check(8'h30, 8'h99, 8'h55, 8'h0F, 8'h03, 1'b1, "periph write forwarded");
        // peripheral write data correctness
        @(negedge clk); io_wr = 1; io_port = 8'h31; io_wdata = 8'h77;
        #1;
        if (periph_wdata !== 8'h77 || periph_port !== 8'h31) begin
            errors = errors + 1;
            $display("  MISMATCH (periph data): wdata=%02h port=%02h", periph_wdata, periph_port);
        end
        @(posedge clk); #1; io_wr = 0;

        // ---- board registers survive peripheral writes ----
        wr_check(8'h40, 8'h12, 8'h55, 8'h0F, 8'h03, 1'b1, "periph write leaves board regs");

        // ---- reset clears board outputs ----
        @(negedge clk); rst_n = 0; @(posedge clk); #1;
        if (leds !== 8'h00 || seg_value !== 8'h00 || seg_enable !== 8'h00) begin
            errors = errors + 1;
            $display("  MISMATCH (reset): leds=%02h seg_val=%02h seg_en=%02h", leds, seg_value, seg_enable);
        end

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
