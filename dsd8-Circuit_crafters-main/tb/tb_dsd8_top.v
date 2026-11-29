// tb_dsd8_top.v -- self-checking unit testbench for rtl/dsd8_top.v
// Pattern per tb/README.md. dsd8_top is pure integration (cpu + imem +
// io_bus), so this TB checks the board-facing wiring:
//   - program loads and runs through instr_memory
//   - OUT 0x02 reaches the LEDs output
//   - OUT 0x10 / 0x11 reach seg/an with the documented active-low mapping
//     (seg = ~seg_value[6:0], an = ~seg_enable[3:0])
//   - IN reads the switch input; HLT asserts the halted output
//
// Image handling: the TB writes its own hex file at time 0 (instr_memory's
// IMAGE default is overridden to that name) and, because the ordering of
// the two time-0 initial blocks is not defined, ALSO overwrites the ROM
// contents hierarchically at #1 -- deterministic either way.

`timescale 1ns/1ps

module tb_dsd8_top;

    reg        clk, rst_n;
    reg  [7:0] switches;
    reg  [4:0] buttons;
    wire [7:0] leds;
    wire [6:0] seg;
    wire [3:0] an;
    wire       halted;

    integer errors;
    integer lines;

    dsd8_top dut (
        .clk(clk), .rst_n(rst_n),
        .switches(switches), .buttons(buttons),
        .leds(leds), .seg(seg), .an(an), .halted(halted)
    );

    // make instr_memory load OUR image name, not the default
    defparam dut.u_imem.IMAGE = "tb_dsd8_top_image.hex";

    initial clk = 1'b0;
    always #5 clk = ~clk;

    localparam NWORDS = 8;
    reg [15:0] prog [0:NWORDS-1];

    initial begin : write_image
        integer f, j;
        for (j = 0; j < NWORDS; j = j + 1) prog[j] = 16'h0000;
        prog[0] = 16'h12A5;   // LDI R1,0xA5
        prog[1] = 16'hE302;   // OUT 0x02,R1   -> LEDs   (dir bit set)
        prog[2] = 16'h140F;   // LDI R2,0x0F
        prog[3] = 16'hE510;   // OUT 0x10,R2   -> seg_value (rs=2, dir=1)
        prog[4] = 16'h1603;   // LDI R3,0x03
        prog[5] = 16'hE711;   // OUT 0x11,R3   -> seg_enable (rs=3, dir=1)
        prog[6] = 16'hE800;   // IN  R4,0x00   -> switches
        prog[7] = 16'hF000;   // HLT
        f = $fopen("tb_dsd8_top_image.hex", "w");
        // write the full 512-word range so $readmemh does not warn
        for (j = 0; j < 512; j = j + 1) $fwrite(f, "%04h\n", (j < NWORDS) ? prog[j] : 16'h0000);
        $fclose(f);
    end

    // belt and braces: even if $readmemh lost the time-0 race against the
    // file write above, the ROM contents are correct from #1 onwards.
    initial begin : force_load
        integer j;
        #1;
        for (j = 0; j < 512; j = j + 1)
            dut.u_imem.mem[j] = (j < NWORDS) ? prog[j] : 16'h0000;
    end

    always @(posedge clk) begin
        if (rst_n && dut.u_cpu.retire) lines = lines + 1;
    end

    initial begin
        errors = 0; lines = 0;
        rst_n = 0; switches = 8'hC3; buttons = 5'h00;
        repeat (4) @(posedge clk);
        rst_n = 1;
        @(posedge halted);
        repeat (2) @(posedge clk);
        #1;

        if (leds !== 8'hA5) begin
            errors = errors + 1;
            $display("  MISMATCH (leds): %02h expected a5", leds);
        end
        // seg_value was written 0x0F (R2); board segments are active-low,
        // so the seg output shows ~0x0F = 7'h70
        if (seg !== ~7'h0F) begin
            errors = errors + 1;
            $display("  MISMATCH (seg): %b expected %b (active-low of 0x0F)", seg, ~7'h0F);
        end
        if (an !== 4'b1100) begin
            errors = errors + 1;
            $display("  MISMATCH (an): %b expected 1100 (active-low)", an);
        end
        if (dut.u_io_bus.seg_value !== 8'h0F) begin
            errors = errors + 1;
            $display("  MISMATCH (seg_value reg): %02h expected 0f", dut.u_io_bus.seg_value);
        end
        if (dut.u_cpu.u_rf.regs[4] !== 8'hC3) begin
            errors = errors + 1;
            $display("  MISMATCH (IN R4,0x00): %02h expected c3 (switches)", dut.u_cpu.u_rf.regs[4]);
        end
        if (lines !== 8) begin
            errors = errors + 1;
            $display("  MISMATCH (count): retired %0d instructions, expected 8", lines);
        end

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
