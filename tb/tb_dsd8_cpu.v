`timescale 1ns/1ps

module tb_dsd8_cpu;

    reg clk, rst_n;
    wire [8:0] imem_addr;
    wire [15:0] imem_data;
    wire [7:0] io_port, io_wdata;
    wire io_rd, io_wr, halted, retire;
    wire [8:0] retire_pc;
    wire [15:0] retire_ir;
    wire retire_rf_we, retire_mem_we;
    wire [2:0] retire_rf_addr;
    wire [7:0] retire_rf_data, retire_mem_addr, retire_mem_data;
    wire [3:0] retire_flags;
    integer errors;
    integer retired_count;

    instr_memory #(
        .IMAGE("tb/system_test.hex")
    ) imem (
        .clk(clk),
        .addr(imem_addr),
        .data(imem_data)
    );

    dsd8_cpu dut (
        .clk(clk),
        .rst_n(rst_n),
        .imem_addr(imem_addr),
        .imem_data(imem_data),
        .io_port(io_port),
        .io_wdata(io_wdata),
        .io_rdata(8'h00),
        .io_rd(io_rd),
        .io_wr(io_wr),
        .io_ready(1'b1),
        .halted(halted),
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

    always #5 clk = ~clk;

    always @(posedge clk) begin
        if (rst_n && retire) begin
            case (retired_count)
                0: if (retire_pc !== 9'h000 || retire_ir !== 16'h12A5
                       || !retire_rf_we || retire_rf_addr !== 3'd1
                       || retire_rf_data !== 8'hA5) errors = errors + 1;
                1: if (retire_pc !== 9'h001 || retire_ir !== 16'hE302
                       || retire_rf_we || retire_rf_addr !== 3'd0
                       || retire_rf_data !== 8'h00) errors = errors + 1;
                2: if (retire_pc !== 9'h002 || retire_ir !== 16'h143C
                       || !retire_rf_we || retire_rf_addr !== 3'd2
                       || retire_rf_data !== 8'h3C) errors = errors + 1;
                3: if (retire_pc !== 9'h003 || retire_ir !== 16'hE510
                       || retire_rf_we || retire_rf_addr !== 3'd0) errors = errors + 1;
                4: if (retire_pc !== 9'h004 || retire_ir !== 16'h1603
                       || !retire_rf_we || retire_rf_addr !== 3'd3
                       || retire_rf_data !== 8'h03) errors = errors + 1;
                5: if (retire_pc !== 9'h005 || retire_ir !== 16'hE711
                       || retire_rf_we || retire_rf_addr !== 3'd0) errors = errors + 1;
                6: if (retire_pc !== 9'h006 || retire_ir !== 16'hF000
                       || retire_rf_we || retire_mem_we) errors = errors + 1;
                default: begin
                end
            endcase
            if (retire_mem_we || retire_mem_addr !== 8'h00
                    || retire_mem_data !== 8'h00 || retire_flags !== 4'h0)
                errors = errors + 1;
            retired_count = retired_count + 1;
        end
    end

    initial begin
        errors = 0;
        retired_count = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        repeat (3) @(negedge clk);
        rst_n = 1'b1;
        wait (halted);
        #1;
        if (retired_count != 7) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
