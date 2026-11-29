// tb_dashboard.v -- instrumentation harness for the DSD-8 Studio dashboard.
//
// This is NOT the grading harness (tb/tb_dsd8.v is frozen and untouched).
// It lives in sim/, is never synthesised, and instantiates the real design
// (dsd8_cpu + instr_memory + io_bus + the reference peripherals) with the
// same wiring as tb_dsd8.v, then emits ONE LINE PER CLOCK CYCLE of the
// observable bus signals plus the DUT's internal control state, so the
// dashboard shows cycle-by-cycle behaviour from actual simulation -- no
// fabricated data anywhere.
//
// File protocol (space-separated, one record type per line):
//   C <cyc> <pc> <ir> <retire> <halted> <stall> <pc_en> <pc_load> <rf_we>
//     <mem_we> <io_rd> <io_wr> <port> <wdata> <rdata> <ready> <flags_we>
//     <wb_sel> <leds> <segv> <sege>              -- per-cycle snapshot
//   G <r0>..<r7>                                 -- register file snapshot
//   R <cyc> <pc> <ir> <rf_we> <rf_addr> <rf_data> <mem_we> <mem_addr>
//     <mem_data> <zncv>                          -- a retired instruction
//   W <addr> <val>                               -- data-memory write
//   S <r0>..<r7> <zncv> <cyc> <halted>           -- final state
//   D <addr> <val>                               -- nonzero DMEM at end
//   U <val>                                      -- one UART TX byte observed
//
// The image is "program.hex" and the log is LOG_FILE, both relative to the
// vvp working directory (the dashboard backend sets cwd per program), which
// also sidesteps the nested -P override limitations seen on Icarus 14.0.
// Plusargs: +cycles=N stops after N cycles (absent or 0 = run to halt).

`timescale 1ns/1ps

module tb_dashboard;

    parameter MAX_CYCLES = 500000;
    parameter LOG_FILE   = "dashboard.log";

    reg clk, rst_n;
    reg [7:0] switches;
    reg [4:0] buttons;

    wire [8:0]  imem_addr;
    wire [15:0] imem_data;
    wire [7:0]  io_port, io_wdata, io_rdata;
    wire        io_rd, io_wr, io_ready;
    wire [7:0]  leds, seg_value, seg_enable;
    wire [7:0]  periph_port, periph_wdata, periph_rdata;
    wire        periph_rd, periph_wr, periph_ready;
    wire        halted, retire;
    wire [8:0]  retire_pc;
    wire [15:0] retire_ir;
    wire        retire_rf_we;
    wire [2:0]  retire_rf_addr;
    wire [7:0]  retire_rf_data;
    wire        retire_mem_we;
    wire [7:0]  retire_mem_addr, retire_mem_data;
    wire [3:0]  retire_flags;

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

    instr_memory imem (.clk(clk), .addr(imem_addr), .data(imem_data));

    io_bus io_bus_inst (
        .clk(clk), .rst_n(rst_n),
        .io_port(io_port), .io_wdata(io_wdata), .io_rdata(io_rdata),
        .io_rd(io_rd), .io_wr(io_wr), .io_ready(io_ready),
        .switches(switches), .buttons(buttons),
        .leds(leds), .seg_value(seg_value), .seg_enable(seg_enable),
        .periph_port(periph_port), .periph_wdata(periph_wdata),
        .periph_rdata(periph_rdata), .periph_rd(periph_rd),
        .periph_wr(periph_wr), .periph_ready(periph_ready)
    );

    dsd8_ref_peripherals peripherals (
        .clk(clk), .rst_n(rst_n),
        .periph_port(periph_port), .periph_wdata(periph_wdata),
        .periph_rdata(periph_rdata), .periph_rd(periph_rd),
        .periph_wr(periph_wr), .periph_ready(periph_ready)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    initial begin
        rst_n = 1'b0;
        switches = 8'h00;
        buttons  = 5'h00;
        // >= 4 full clock cycles low (R7), then release on a NEGEDGE: the
        // whole first exposed cycle is cleanly settled (no same-timestep
        // race between reset release and the first sampled edge).
        repeat (4) @(posedge clk);
        @(negedge clk);
        rst_n = 1'b1;
    end

    integer f;
    integer cyc;
    integer max_cycles;
    reg     done;
    integer n_uart;
    reg [7:0] uart_log [0:255];

    wire stall = (io_rd | io_wr) && !io_ready;   // CPU waiting on a peripheral
    // FSM state code: 0=running, 1=waiting (io_ready low), 2=halted
    wire [1:0] fsm_code = halted ? 2'd2 : stall ? 2'd1 : 2'd0;

    initial begin
        f = $fopen(LOG_FILE, "w");
        if (!$value$plusargs("cycles=%d", max_cycles)) max_cycles = 0;
        cyc = 0;
        done = 1'b0;
        n_uart = 0;
    end

    // one snapshot per clock, all inside a single block so nothing races
    always @(posedge clk) begin
        if (rst_n && !done) begin
            cyc = cyc + 1;
            $fwrite(f, "C %0d %03x %04x %b %b %b %b %b %b %b %b %b %02x %02x %02x %b %b %b %02x %02x %02x %0d %02x %02x %02x %b %b %b %b %02x %02x %02x %02x %b\n",
                    cyc, imem_addr, imem_data, retire, halted, stall,
                    u_cpu.u_cu.pc_en, u_cpu.u_cu.pc_load,
                    u_cpu.u_cu.rf_we, u_cpu.u_cu.mem_we,
                    io_rd, io_wr, io_port, io_wdata, io_rdata, io_ready,
                    u_cpu.u_cu.flags_we, u_cpu.u_cu.wb_sel,
                    leds, seg_value, seg_enable,
                    fsm_code,
                    u_cpu.u_alu.a, u_cpu.u_alu.b, u_cpu.u_alu.result,
                    u_cpu.u_alu.flag_z, u_cpu.u_alu.flag_n,
                    u_cpu.u_alu.flag_c, u_cpu.u_alu.flag_v,
                    u_cpu.dmem_rdata, u_cpu.wb_data,
                    u_cpu.rf_rd1, u_cpu.rf_rd2, u_cpu.rf_we_q);
            $fwrite(f, "G %02x %02x %02x %02x %02x %02x %02x %02x\n",
                    u_cpu.u_rf.regs[0], u_cpu.u_rf.regs[1],
                    u_cpu.u_rf.regs[2], u_cpu.u_rf.regs[3],
                    u_cpu.u_rf.regs[4], u_cpu.u_rf.regs[5],
                    u_cpu.u_rf.regs[6], u_cpu.u_rf.regs[7]);
            if (retire) begin
                $fwrite(f, "R %0d %03x %04x %b %0d %02x %b %02x %02x %b%b%b%b\n",
                        cyc, retire_pc, retire_ir,
                        retire_rf_we, retire_rf_addr, retire_rf_data,
                        retire_mem_we, retire_mem_addr, retire_mem_data,
                        retire_flags[3], retire_flags[2],
                        retire_flags[1], retire_flags[0]);
            end
            if (u_cpu.u_cu.mem_we) begin
                $fwrite(f, "W %02x %02x\n", u_cpu.rf_rd1, u_cpu.rf_rd2);
            end
            if (io_wr && io_ready && io_port == 8'h20 && n_uart < 256) begin
                uart_log[n_uart] = io_wdata;
                n_uart = n_uart + 1;
            end
            if (halted || (max_cycles > 0 && cyc >= max_cycles)) begin
                done = 1'b1;
            end
        end
    end

    integer j;
    initial begin
        wait (done === 1'b1);
        #1;   // let the last cycle's writes land before summarising
        $fwrite(f, "S %02x %02x %02x %02x %02x %02x %02x %02x %b%b%b%b %0d %b\n",
                u_cpu.u_rf.regs[0], u_cpu.u_rf.regs[1],
                u_cpu.u_rf.regs[2], u_cpu.u_rf.regs[3],
                u_cpu.u_rf.regs[4], u_cpu.u_rf.regs[5],
                u_cpu.u_rf.regs[6], u_cpu.u_rf.regs[7],
                u_cpu.u_flags.flags_out[3], u_cpu.u_flags.flags_out[2],
                u_cpu.u_flags.flags_out[1], u_cpu.u_flags.flags_out[0],
                cyc, halted);
        for (j = 0; j < 256; j = j + 1) begin
            if (u_cpu.u_dmem.mem[j] !== 8'h00) begin
                $fwrite(f, "D %02x %02x\n", j[7:0], u_cpu.u_dmem.mem[j]);
            end
        end
        for (j = 0; j < n_uart; j = j + 1) begin
            $fwrite(f, "U %02x\n", uart_log[j]);
        end
        $fwrite(f, "X\n");   // end marker
        $fclose(f);
        $finish;
    end

endmodule
