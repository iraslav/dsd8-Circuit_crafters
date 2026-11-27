// dsd8_top.v -- system top level
// Owner: shared (whole team integrates this together)
// Spec: Section 5.1. Port list is FROZEN -- do not rename or resize.
//
// Wires dsd8_cpu + instr_memory + io_bus together for board bring-up and
// the demonstration deliverable (Section 9.3, item 5). tb_dsd8.v does NOT
// instantiate this module -- it instantiates dsd8_cpu directly (Section
// 8.3) -- so dsd8_top only matters for the board and the demo, not for
// conformance grading.
//
// Board-facing mapping decisions (recorded for the design report):
//   - leds           : io_bus register for port 0x02, passed straight out.
//   - seg / an       : the template's placeholder note says the board's
//                      segments and digit enables are active-low, so the
//                      written seg_value/seg_enable patterns are inverted
//                      here: seg = ~seg_value[6:0], an = ~seg_enable[3:0].
//   - UART/timer/SLOW_ECHO (ports >= 0x20) have no board home in this
//     template, so io_bus's peripheral-facing side is tied off: reads
//     return 0x00 and are never stalled. The simulation top (tb_dsd8.v)
//     connects the real reference peripherals instead.

module dsd8_top (
    input  wire       clk,
    input  wire       rst_n,       // synchronous, active low
    input  wire [7:0] switches,    // board slide switches  -> port 0x00
    input  wire [4:0] buttons,     // {btnU,btnD,btnL,btnR,btnC} -> port 0x01
    output wire [7:0] leds,        // board LEDs             <- port 0x02
    output wire [6:0] seg,         // seven-segment segments <- port 0x10
    output wire [3:0] an,          // seven-segment digit enables
    output wire       halted       // asserted after HLT retires
);

    // ---- CPU <-> memories / I/O ----
    wire [8:0]  imem_addr;
    wire [15:0] imem_data;
    wire [7:0]  io_port, io_wdata, io_rdata;
    wire        io_rd, io_wr, io_ready;
    // ---- active-low segment/digit mapping (see header note) ----
    // seg_value[7] and seg_enable[7:4] are deliberately unused: the board
    // outputs are 7 segments and 4 digits.
    // verilator lint_off UNUSEDSIGNAL
    wire [7:0]  seg_value, seg_enable;
    // verilator lint_on UNUSEDSIGNAL

    // ---- peripheral side tied off on the board (see header note) ----
    // The retire_* trace interface is only consumed by the grading harness
    // (tb_dsd8.v), not by the board top -- tied off here.
    // verilator lint_off UNUSEDSIGNAL
    wire [7:0]  unused_periph_port;
    wire [7:0]  unused_periph_wdata;
    wire        unused_periph_rd;
    wire        unused_periph_wr;
    wire        unused_retire;
    wire [8:0]  unused_retire_pc;
    wire [15:0] unused_retire_ir;
    wire        unused_retire_rf_we;
    wire [2:0]  unused_retire_rf_addr;
    wire [7:0]  unused_retire_rf_data;
    wire        unused_retire_mem_we;
    wire [7:0]  unused_retire_mem_addr;
    wire [7:0]  unused_retire_mem_data;
    wire [3:0]  unused_retire_flags;
    // verilator lint_on UNUSEDSIGNAL

    dsd8_cpu u_cpu (
        .clk             (clk),
        .rst_n           (rst_n),
        .imem_addr       (imem_addr),
        .imem_data       (imem_data),
        .io_port         (io_port),
        .io_wdata        (io_wdata),
        .io_rdata        (io_rdata),
        .io_rd           (io_rd),
        .io_wr           (io_wr),
        .io_ready        (io_ready),
        .halted          (halted),
        .retire          (unused_retire),
        .retire_pc       (unused_retire_pc),
        .retire_ir       (unused_retire_ir),
        .retire_rf_we    (unused_retire_rf_we),
        .retire_rf_addr  (unused_retire_rf_addr),
        .retire_rf_data  (unused_retire_rf_data),
        .retire_mem_we   (unused_retire_mem_we),
        .retire_mem_addr (unused_retire_mem_addr),
        .retire_mem_data (unused_retire_mem_data),
        .retire_flags    (unused_retire_flags)
    );

    instr_memory u_imem (
        .clk  (clk),
        .addr (imem_addr),
        .data (imem_data)
    );

    io_bus u_io_bus (
        .clk          (clk),
        .rst_n        (rst_n),
        .io_port      (io_port),
        .io_wdata     (io_wdata),
        .io_rdata     (io_rdata),
        .io_rd        (io_rd),
        .io_wr        (io_wr),
        .io_ready     (io_ready),
        .switches     (switches),
        .buttons      (buttons),
        .leds         (leds),
        .seg_value    (seg_value),
        .seg_enable   (seg_enable),
        .periph_port  (unused_periph_port),
        .periph_wdata (unused_periph_wdata),
        .periph_rdata (8'h00),      // no peripherals on the board template
        .periph_rd    (unused_periph_rd),
        .periph_wr    (unused_periph_wr),
        .periph_ready (1'b1)        // never stall on the board
    );

    // ---- active-low segment/digit mapping (see header note) ----
    // seg_value[7] and seg_enable[7:4] are deliberately unused: the board
    // outputs are 7 segments and 4 digits.
    // verilator lint_off UNUSEDSIGNAL
    assign seg = ~seg_value[6:0];
    assign an  = ~seg_enable[3:0];
    // verilator lint_on UNUSEDSIGNAL

endmodule
