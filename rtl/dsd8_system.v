// dsd8_system.v -- shared system implementation
// Owner: shared (whole team integrates this together)
// Spec: Section 5.1. Port list is FROZEN -- do not rename or resize.

module dsd8_system #(
    parameter IMAGE = "program.hex",
    parameter SPI_ENABLE = 1'b0
) (
    input  wire       clk,
    input  wire       rst_n,       // synchronous, active low
    input  wire [7:0] switches,    // board slide switches  -> port 0x00
    input  wire [4:0] buttons,     // {btnU,btnD,btnL,btnR,btnC} -> port 0x01
    output wire [7:0] leds,        // board LEDs             <- port 0x02
    output wire [6:0] seg,         // seven-segment segments <- port 0x10
    output wire [3:0] an,          // seven-segment digit enables
    output wire       halted,      // asserted after HLT retires
    /* verilator lint_off UNUSEDSIGNAL */
    input  wire       spi_miso,
    /* verilator lint_on UNUSEDSIGNAL */
    output wire       spi_sclk,
    output wire       spi_mosi,
    output wire       spi_cs_n
);

    wire [8:0] imem_addr;
    wire [15:0] imem_data;
    wire [7:0] io_port, io_wdata, io_rdata;
    wire io_rd, io_wr, io_ready;
    wire [7:0] seg_value;
    /* verilator lint_off UNUSEDSIGNAL */
    wire [7:0] seg_enable;
    /* verilator lint_on UNUSEDSIGNAL */
    wire [7:0] periph_port, periph_wdata, periph_rdata;
    wire periph_rd, periph_wr, periph_ready;
    wire periph_request = periph_rd | periph_wr;
    /* verilator lint_off UNUSEDSIGNAL */
    wire [7:0] spi_port, spi_wdata;
    wire spi_rd, spi_wr;
    /* verilator lint_on UNUSEDSIGNAL */
    wire [7:0] spi_rdata;
    wire spi_ready;
    wire cpu_halted;
    /* verilator lint_off UNUSEDSIGNAL */
    wire retire;
    wire [8:0] retire_pc;
    wire [15:0] retire_ir;
    wire retire_rf_we, retire_mem_we;
    wire [2:0] retire_rf_addr;
    wire [7:0] retire_rf_data, retire_mem_addr, retire_mem_data;
    wire [3:0] retire_flags;
    /* verilator lint_on UNUSEDSIGNAL */

    reg [7:0] timer_count;
    reg timer_enable;
    reg [7:0] slow_echo_value;
    reg [2:0] slow_echo_delay;
    reg slow_echo_busy;
    reg [2:0] peripheral_counter;
    reg [17:0] refresh_counter;

    reg [3:0] display_nibble;
    reg [3:0] an_r;
    reg [6:0] seg_r;
    reg [1:0] display_digit;

    assign halted = cpu_halted;
    assign periph_ready = periph_request
                        && ((periph_port == 8'h40)
                            ? (slow_echo_busy && (slow_echo_delay == 3'h0))
                            : 1'b1);

    // This top-level interface has no UART pins; simulation uses the
    // separate reference models in sim/peripherals.v.
    instr_memory #(
        .IMAGE(IMAGE)
    ) imem (
        .clk(clk),
        .addr(imem_addr),
        .data(imem_data)
    );

    dsd8_cpu cpu (
        .clk(clk),
        .rst_n(rst_n),
        .imem_addr(imem_addr),
        .imem_data(imem_data),
        .io_port(io_port),
        .io_wdata(io_wdata),
        .io_rdata(io_rdata),
        .io_rd(io_rd),
        .io_wr(io_wr),
        .io_ready(io_ready),
        .halted(cpu_halted),
        .retire(retire),
        .retire_pc(retire_pc),
        .retire_ir(retire_ir),
        .retire_rf_we(retire_rf_we),
        .retire_rf_addr(retire_rf_addr),
        .retire_rf_data(retire_rf_data),
        .retire_mem_we(retire_mem_we),
        .retire_mem_addr(retire_mem_addr),
        .retire_mem_data(retire_mem_data),
        .retire_flags(retire_flags)
    );

    io_bus #(
        .SPI_ENABLE(SPI_ENABLE)
    ) bus (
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
        .spi_rdata(spi_rdata),
        .spi_ready(spi_ready)
    );

    generate
        if (SPI_ENABLE) begin : spi_enabled
            spi_master spi (
                .clk(clk),
                .rst_n(rst_n),
                .io_port(spi_port),
                .io_wdata(spi_wdata),
                .io_rd(spi_rd),
                .io_wr(spi_wr),
                .io_rdata(spi_rdata),
                .io_ready(spi_ready),
                .spi_miso(spi_miso),
                .spi_sclk(spi_sclk),
                .spi_mosi(spi_mosi),
                .spi_cs_n(spi_cs_n)
            );
        end else begin : spi_disabled
            assign spi_rdata = 8'h00;
            assign spi_ready = 1'b1;
            assign spi_sclk = 1'b0;
            assign spi_mosi = 1'b0;
            assign spi_cs_n = 1'b1;
        end
    endgenerate

    always @(posedge clk) begin
        if (!rst_n) begin
            timer_count <= 8'h00;
            timer_enable <= 1'b0;
            slow_echo_value <= 8'h00;
            slow_echo_delay <= 3'h0;
            slow_echo_busy <= 1'b0;
            peripheral_counter <= 3'h0;
            refresh_counter <= 18'h00000;
        end else begin
            refresh_counter <= refresh_counter + 18'h00001;
            peripheral_counter <= peripheral_counter + 3'h1;
            if (periph_port == 8'h40 && (periph_rd || periph_wr)
                    && !slow_echo_busy) begin
                slow_echo_busy <= 1'b1;
                slow_echo_delay <= peripheral_counter;
                if (periph_wr) slow_echo_value <= periph_wdata;
            end else if (slow_echo_busy) begin
                if (slow_echo_delay == 3'h0) slow_echo_busy <= 1'b0;
                else slow_echo_delay <= slow_echo_delay - 3'h1;
            end
            if (periph_wr && periph_port == 8'h31) begin
                timer_enable <= periph_wdata[0];
                if (periph_wdata[1]) timer_count <= 8'h00;
            end else if (timer_enable) begin
                timer_count <= timer_count + 8'h01;
            end
        end
    end

    assign periph_rdata = (periph_port == 8'h30) ? timer_count
                        : (periph_port == 8'h40) ? slow_echo_value
                        :                        8'h00;

    always @* begin
        an_r = 4'hF;
        display_nibble = 4'h0;
        display_digit = refresh_counter[17:16];

        case (display_digit)
            2'd0: begin
                if (seg_enable[0]) begin
                    an_r = 4'b1110;
                    display_nibble = seg_value[3:0];
                end
            end
            2'd1: begin
                if (seg_enable[1]) begin
                    an_r = 4'b1101;
                    display_nibble = seg_value[7:4];
                end
            end
            2'd2: begin
                if (seg_enable[2]) an_r = 4'b1011;
            end
            2'd3: begin
                if (seg_enable[3]) an_r = 4'b0111;
            end
        endcase

        case (display_nibble)
            4'h0: seg_r = 7'b1000000;
            4'h1: seg_r = 7'b1111001;
            4'h2: seg_r = 7'b0100100;
            4'h3: seg_r = 7'b0110000;
            4'h4: seg_r = 7'b0011001;
            4'h5: seg_r = 7'b0010010;
            4'h6: seg_r = 7'b0000010;
            4'h7: seg_r = 7'b1111000;
            4'h8: seg_r = 7'b0000000;
            4'h9: seg_r = 7'b0010000;
            4'hA: seg_r = 7'b0001000;
            4'hB: seg_r = 7'b0000011;
            4'hC: seg_r = 7'b1000110;
            4'hD: seg_r = 7'b0100001;
            4'hE: seg_r = 7'b0000110;
            4'hF: seg_r = 7'b0001110;
            default: seg_r = 7'b1111111;
        endcase
    end

    assign seg = seg_r;
    assign an = an_r;

endmodule
