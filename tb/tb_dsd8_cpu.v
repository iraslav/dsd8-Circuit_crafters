// tb_dsd8_cpu.v -- self-checking integration testbench for rtl/dsd8_cpu.v
// Pattern per tb/README.md, mirroring the conformance methodology at unit
// scale: the program below was assembled with tools/dsd8asm.py and run
// through tools/dsd8sim.py to produce the golden trace embedded here -- the
// expected values come from the instructor tools, NOT from this RTL.
//
// The program exercises ALU flags, taken/not-taken branches, data-memory
// write/read, LED/7-seg writes, and both SLOW_ECHO directions (the real
// reference peripherals are instantiated, so the io_ready stall path is
// covered: the golden trace cannot see stalls, but the retire lines must
// still match it exactly).
//
// Checks:
//   - every retire line (10-field format, Section 8.2) equals the golden
//   - total retire count, halted at end
//   - both SLOW_ECHO accesses actually stalled (>= 1 wait cycle)
//   - LEDs register value visible on the io_bus

`timescale 1ns/1ps

module tb_dsd8_cpu;

    reg clk, rst_n;
    reg [7:0] switches, buttons;

    // ---- fetch interface: local ROM (self-contained; no image file) ----
    wire [8:0]  imem_addr;
    wire [15:0] imem_data;
    reg  [15:0] rom [0:511];
    assign imem_data = rom[imem_addr];

    // ---- I/O wiring: real io_bus + reference peripherals ----
    wire [7:0] io_port, io_wdata, io_rdata;
    wire       io_rd, io_wr, io_ready;
    wire [7:0] leds, seg_value, seg_enable;
    wire [7:0] periph_port, periph_wdata, periph_rdata;
    wire       periph_rd, periph_wr, periph_ready;

    // ---- trace ----
    wire        halted, retire;
    wire [8:0]  retire_pc;
    wire [15:0] retire_ir;
    wire        retire_rf_we;
    wire [2:0]  retire_rf_addr;
    wire [7:0]  retire_rf_data;
    wire        retire_mem_we;
    wire [7:0]  retire_mem_addr, retire_mem_data;
    wire [3:0]  retire_flags;

    integer errors;
    integer lines;
    integer stall_out_cycles, stall_in_cycles;
    integer counting_out, counting_in;

    dsd8_cpu u_cpu (
        .clk(clk), .rst_n(rst_n),
        .imem_addr(imem_addr), .imem_data(imem_data),
        .io_port(io_port), .io_wdata(io_wdata), .io_rdata(io_rdata),
        .io_rd(io_rd), .io_wr(io_wr), .io_ready(io_ready),
        .halted(halted), .retire(retire),
        .retire_pc(retire_pc), .retire_ir(retire_ir),
        .retire_rf_we(retire_rf_we), .retire_rf_addr(retire_rf_addr),
        .retire_rf_data(retire_rf_data), .retire_mem_we(retire_mem_we),
        .retire_mem_addr(retire_mem_addr), .retire_mem_data(retire_mem_data),
        .retire_flags(retire_flags)
    );

    io_bus u_io_bus (
        .clk(clk), .rst_n(rst_n),
        .io_port(io_port), .io_wdata(io_wdata), .io_rdata(io_rdata),
        .io_rd(io_rd), .io_wr(io_wr), .io_ready(io_ready),
        .switches(switches), .buttons(buttons),
        .leds(leds), .seg_value(seg_value), .seg_enable(seg_enable),
        .periph_port(periph_port), .periph_wdata(periph_wdata),
        .periph_rdata(periph_rdata), .periph_rd(periph_rd),
        .periph_wr(periph_wr), .periph_ready(periph_ready)
    );

    dsd8_ref_peripherals u_peripherals (
        .clk(clk), .rst_n(rst_n),
        .periph_port(periph_port), .periph_wdata(periph_wdata),
        .periph_rdata(periph_rdata), .periph_rd(periph_rd),
        .periph_wr(periph_wr), .periph_ready(periph_ready)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    // ---- program (assembled with tools/dsd8asm.py -- see listing) ----
    initial begin : load_program
        integer j;
        for (j = 0; j < 512; j = j + 1) rom[j] = 16'h0000;   // NOP filler
        rom[0]  = 16'h1255;   // LDI R1,0x55
        rom[1]  = 16'hE302;   // OUT 0x02,R1
        rom[2]  = 16'hE340;   // OUT 0x40,R1   (SLOW_ECHO write: stalls)
        rom[3]  = 16'hE440;   // IN R2,0x40    (SLOW_ECHO read: stalls)
        rom[4]  = 16'h4650;   // ADD R3,R1,R2  -> 0xAA, N=1
        rom[5]  = 16'h1810;   // LDI R4,0x10
        rom[6]  = 16'h3700;   // ST [R4],R3    -> dmem[0x10]=0xAA
        rom[7]  = 16'h2B00;   // LD R5,[R4]    -> 0xAA
        rom[8]  = 16'h5D58;   // SUB R6,R5,R3  -> 0, Z=1 C=1
        rom[9]  = 16'hD00B;   // BEQ OK (taken; skips LDI R7,0xEE)
        rom[10] = 16'h1EEE;   // LDI R7,0xEE   (skipped)
        rom[11] = 16'hE000;   // OK: IN R0,0x00
        rom[12] = 16'hEE22;   // IN R7,0x22 (UART status = 0)
        rom[13] = 16'hEB10;   // OUT 0x10,R5
        rom[14] = 16'hF000;   // HLT
    end

    // ---- golden trace from tools/dsd8sim.py (14 retired instructions) ----
    reg [8*48-1:0] golden [0:13];
    reg [8*48-1:0] got_line;
    reg [8*48-1:0] exp_line;

    initial begin : load_golden
        golden[0]  = "0001 000 1255 1 1 55 0 00 00 0000";
        golden[1]  = "0002 001 e302 0 0 00 0 00 00 0000";
        golden[2]  = "0003 002 e340 0 0 00 0 00 00 0000";
        golden[3]  = "0004 003 e440 1 2 55 0 00 00 0000";
        golden[4]  = "0005 004 4650 1 3 aa 0 00 00 0101";
        golden[5]  = "0006 005 1810 1 4 10 0 00 00 0101";
        golden[6]  = "0007 006 3700 0 0 00 1 10 aa 0101";
        golden[7]  = "0008 007 2b00 1 5 aa 0 00 00 0101";
        golden[8]  = "0009 008 5d58 1 6 00 0 00 00 1010";
        golden[9]  = "0010 009 d00b 0 0 00 0 00 00 1010";
        golden[10] = "0011 00b e000 1 0 00 0 00 00 1010";
        golden[11] = "0012 00c ee22 1 7 00 0 00 00 1010";
        golden[12] = "0013 00d eb10 0 0 00 0 00 00 1010";
        golden[13] = "0014 00e f000 0 0 00 0 00 00 1010";
    end

    // ---- trace sampler: same 10-field format as the harness ----
    always @(posedge clk) begin
        if (rst_n && retire) begin
            $sformat(got_line, "%04d %03x %04x %01d %01d %02x %01d %02x %02x %01d%01d%01d%01d",
                     lines + 1, retire_pc, retire_ir,
                     retire_rf_we, retire_rf_addr, retire_rf_data,
                     retire_mem_we, retire_mem_addr, retire_mem_data,
                     retire_flags[3], retire_flags[2],
                     retire_flags[1], retire_flags[0]);
            if (lines < 14) begin
                exp_line = golden[lines];
                if (got_line !== exp_line) begin
                    errors = errors + 1;
                    $display("  MISMATCH line %0d:\n    got:  %0s\n    gold: %0s",
                             lines + 1, got_line, exp_line);
                end
            end
            lines = lines + 1;
            counting_out = 0;
            counting_in  = 0;
        end else if (rst_n && !retire) begin
            if (io_wr && io_port == 8'h40) counting_out = counting_out + 1;
            if (io_rd && io_port == 8'h40) counting_in  = counting_in + 1;
            stall_out_cycles = counting_out > stall_out_cycles ? counting_out : stall_out_cycles;
            stall_in_cycles  = counting_in  > stall_in_cycles  ? counting_in  : stall_in_cycles;
        end
    end

    initial begin
        errors = 0; lines = 0;
        stall_out_cycles = 0; stall_in_cycles = 0;
        counting_out = 0; counting_in = 0;
        rst_n = 0; switches = 8'h00; buttons = 5'h00;
        repeat (4) @(posedge clk);
        rst_n = 1;
        @(posedge halted);
        repeat (2) @(posedge clk);   // let any post-halt activity show itself
        #1;

        if (lines !== 14) begin
            errors = errors + 1;
            $display("  MISMATCH (count): retired %0d instructions, expected 14", lines);
        end
        if (stall_out_cycles < 1 || stall_in_cycles < 1) begin
            errors = errors + 1;
            $display("  MISMATCH (handshake): SLOW_ECHO stalls out=%0d in=%0d, both expected >= 1",
                     stall_out_cycles, stall_in_cycles);
        end else begin
            $display("  HANDSHAKE: SLOW_ECHO write stalled %0d cycles, read stalled %0d cycles",
                     stall_out_cycles, stall_in_cycles);
        end
        if (leds !== 8'h55) begin
            errors = errors + 1;
            $display("  MISMATCH (leds): %02h expected 55", leds);
        end
        if (u_cpu.u_dmem.mem[16'h10] !== 8'hAA) begin
            errors = errors + 1;
            $display("  MISMATCH (dmem[0x10]): %02h expected aa", u_cpu.u_dmem.mem[16'h10]);
        end

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
