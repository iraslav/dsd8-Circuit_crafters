`timescale 1ns/1ps

module dashboard_tb;

    parameter integer MAX_CYCLES = 5000;
    parameter [7:0] SPI_RX_BYTE = 8'h3C;
    parameter [7:0] SWITCHES = 8'h00;
    parameter [4:0] BUTTONS = 5'h00;

    reg clk;
    reg rst_n;
    reg spi_miso;
    reg [7:0] switches;
    reg [4:0] buttons;
    wire [7:0] leds;
    wire [6:0] seg;
    wire [3:0] an;
    wire halted;
    wire spi_sclk;
    wire spi_mosi;
    wire spi_cs_n;

    integer trace_file;
    integer memory_file;
    integer cycle_count;
    integer slave_bit;
    integer address;

    reg [8:0] snap_pc;
    reg [15:0] snap_ir;
    reg [1:0] snap_state;
    reg snap_retire;
    reg [8:0] snap_retire_pc;
    reg [15:0] snap_retire_ir;
    reg snap_rf_we;
    reg [2:0] snap_rf_addr;
    reg [7:0] snap_rf_data;
    reg snap_mem_we;
    reg [7:0] snap_mem_addr;
    reg [7:0] snap_mem_data;
    reg [7:0] snap_dmem_addr;
    reg [7:0] snap_dmem_rdata;
    reg [3:0] snap_flags;
    reg snap_io_rd;
    reg snap_io_wr;
    reg snap_io_ready;
    reg [7:0] snap_io_port;
    reg [7:0] snap_io_wdata;
    reg [7:0] snap_io_rdata;
    reg [7:0] snap_alu_a;
    reg [7:0] snap_alu_b;
    reg [7:0] snap_alu_result;

    dsd8_system #(
        .IMAGE("program.hex"),
        .SPI_ENABLE(1'b1)
    ) dut (
        .clk(clk),
        .rst_n(rst_n),
        .switches(switches),
        .buttons(buttons),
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

    always @(negedge spi_cs_n) begin
        slave_bit = 7;
        spi_miso = SPI_RX_BYTE[7];
    end

    always @(negedge spi_sclk) begin
        if (!spi_cs_n && slave_bit > 0) begin
            slave_bit = slave_bit - 1;
            spi_miso = SPI_RX_BYTE[slave_bit];
        end
    end

    always @(posedge clk) begin
        if (rst_n) begin
            cycle_count = cycle_count + 1;
            snap_pc = dut.cpu.imem_addr;
            snap_ir = dut.cpu.imem_data;
            snap_state = dut.cpu.control.state;
            snap_retire = dut.cpu.retire;
            snap_retire_pc = dut.cpu.retire_pc;
            snap_retire_ir = dut.cpu.retire_ir;
            snap_rf_we = dut.cpu.retire_rf_we;
            snap_rf_addr = dut.cpu.retire_rf_addr;
            snap_rf_data = dut.cpu.retire_rf_data;
            snap_mem_we = dut.cpu.retire_mem_we;
            snap_mem_addr = dut.cpu.retire_mem_addr;
            snap_mem_data = dut.cpu.retire_mem_data;
            snap_dmem_addr = dut.cpu.dmem_addr;
            snap_dmem_rdata = dut.cpu.dmem_rdata;
            snap_flags = dut.cpu.retire_flags;
            snap_io_rd = dut.cpu.io_rd;
            snap_io_wr = dut.cpu.io_wr;
            snap_io_ready = dut.cpu.io_ready;
            snap_io_port = dut.cpu.io_port;
            snap_io_wdata = dut.cpu.io_wdata;
            snap_io_rdata = dut.cpu.io_rdata;
            snap_alu_a = dut.cpu.rf_rd1;
            snap_alu_b = dut.cpu.rf_rd2;
            snap_alu_result = dut.cpu.alu_result;
            #1;
            $fdisplay(trace_file,
                "%0d,%03x,%04x,%0d,%0d,%03x,%04x,%0d,%0d,%02x,%0d,%02x,%02x,%02x,%02x,%0d,%0d,%0d,%02x,%02x,%02x,%02x,%02x,%02x,%01x,%0d,%0d,%0d,%0d,%02x,%02x,%02x,%02x,%02x,%02x,%02x,%02x,%02x",
                cycle_count, snap_pc, snap_ir, snap_state, snap_retire,
                snap_retire_pc, snap_retire_ir, snap_rf_we, snap_rf_addr,
                snap_rf_data, snap_mem_we, snap_mem_addr, snap_mem_data,
                snap_dmem_addr, snap_dmem_rdata,
                snap_io_rd, snap_io_wr, snap_io_ready, snap_io_port,
                snap_io_wdata, snap_io_rdata, snap_alu_a, snap_alu_b,
                snap_alu_result, snap_flags, halted, spi_sclk, spi_mosi,
                spi_miso, spi_cs_n,
                dut.cpu.registers.regs[0], dut.cpu.registers.regs[1],
                dut.cpu.registers.regs[2], dut.cpu.registers.regs[3],
                dut.cpu.registers.regs[4], dut.cpu.registers.regs[5],
                dut.cpu.registers.regs[6], dut.cpu.registers.regs[7]);
        end
    end

    initial begin
        clk = 1'b0;
        rst_n = 1'b0;
        spi_miso = 1'b0;
        switches = SWITCHES;
        buttons = BUTTONS;
        cycle_count = 0;
        slave_bit = 0;
        trace_file = $fopen("cycles.csv", "w");
        memory_file = 0;
        $fdisplay(trace_file,
            "cycle,pc,ir,state,retire,retire_pc,retire_ir,rf_we,rf_addr,rf_data,mem_we,mem_addr,mem_data,dmem_addr,dmem_rdata,io_rd,io_wr,io_ready,io_port,io_wdata,io_rdata,alu_a,alu_b,alu_result,flags_after,halted,spi_sclk,spi_mosi,spi_miso,spi_cs_n,r0,r1,r2,r3,r4,r5,r6,r7");
        $dumpfile("trace.vcd");
        $dumpvars(0, dut);

        repeat (3) @(negedge clk);
        rst_n = 1'b1;
        while (!halted && cycle_count < MAX_CYCLES) @(negedge clk);
        #2;

        memory_file = $fopen("data_memory.csv", "w");
        for (address = 0; address < 256; address = address + 1)
            $fdisplay(memory_file, "%02x,%02x", address, dut.cpu.dmem.mem[address]);

        $fclose(memory_file);
        $fclose(trace_file);
        $display("DASHBOARD_SIM: cycles=%0d halted=%0d", cycle_count, halted);
        $finish;
    end

endmodule
