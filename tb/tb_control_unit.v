`timescale 1ns/1ps
 
module tb_control_unit;

    reg clk;
    reg rst_n;
    reg [3:0] opcode;
    reg [2:0] cond;
    reg [3:0] flags;
    reg io_ready;
    wire pc_en, pc_load, rf_we, mem_we, io_rd, io_wr, flags_we;
    wire [1:0] wb_sel;
    wire halted, retire;
    integer errors;
    integer i;
    integer take;

    control_unit dut (
        .clk(clk),
        .rst_n(rst_n),
        .opcode(opcode),
        .cond(cond),
        .flags(flags),
        .io_ready(io_ready),
        .pc_en(pc_en),
        .pc_load(pc_load),
        .rf_we(rf_we),
        .mem_we(mem_we),
        .io_rd(io_rd),
        .io_wr(io_wr),
        .flags_we(flags_we),
        .wb_sel(wb_sel),
        .halted(halted),
        .retire(retire)
    );

    always #5 clk = ~clk;

    task advance_to_execute;
        begin
            @(posedge clk);
            #1;
        end
    endtask

    task check_branch;
        input [2:0] test_cond;
        input integer taken;
        reg [3:0] test_flags;
        begin
            test_flags = 4'b0000;
            case (test_cond)
                3'b000: test_flags[3] = taken;
                3'b001: test_flags[3] = !taken;
                3'b010: test_flags[1] = taken;
                3'b011: test_flags[1] = !taken;
                3'b100: test_flags[2] = taken;
                3'b101: test_flags[2] = !taken;
                3'b110: test_flags[0] = taken;
                3'b111: test_flags[0] = !taken;
            endcase
            opcode = 4'hD;
            cond = test_cond;
            flags = test_flags;
            #1;
            if (!retire || !pc_en || pc_load !== taken[0])
                errors = errors + 1;
            @(posedge clk);
            #1;
            advance_to_execute;
        end
    endtask

    task check_control;
        input [3:0] test_opcode;
        input expected_rf_we;
        input expected_mem_we;
        input expected_flags_we;
        input [1:0] expected_wb_sel;
        begin
            opcode = test_opcode;
            io_ready = 1'b1;
            #1;
            if (!retire || rf_we !== expected_rf_we
                    || mem_we !== expected_mem_we
                    || flags_we !== expected_flags_we
                    || wb_sel !== expected_wb_sel)
                errors = errors + 1;
            @(posedge clk);
            #1;
            advance_to_execute;
        end
    endtask

    initial begin
        errors = 0;
        clk = 1'b0;
        rst_n = 1'b0;
        opcode = 4'h0;
        cond = 3'b000;
        flags = 4'b0000;
        io_ready = 1'b1;

        @(posedge clk);
        #1;
        rst_n = 1'b1;
        advance_to_execute;

        for (i = 0; i < 8; i = i + 1) begin
            for (take = 0; take < 2; take = take + 1) begin
                check_branch(i[2:0], take);
            end
        end

        check_control(4'h1, 1'b1, 1'b0, 1'b0, 2'b10);
        check_control(4'h2, 1'b1, 1'b0, 1'b0, 2'b01);
        check_control(4'h3, 1'b0, 1'b1, 1'b0, 2'b00);
        check_control(4'h4, 1'b1, 1'b0, 1'b1, 2'b00);
        check_control(4'hB, 1'b0, 1'b0, 1'b1, 2'b00);

        opcode = 4'hE;
        io_ready = 1'b0;
        #1;
        if (retire || pc_en || rf_we || !io_rd || !io_wr) errors = errors + 1;
        @(posedge clk);
        #1;
        if (retire || pc_en) errors = errors + 1;
        io_ready = 1'b1;
        #1;
        if (!retire || !pc_en || !rf_we) errors = errors + 1;
        @(posedge clk);
        #1;
        advance_to_execute;

        opcode = 4'hF;
        #1;
        if (!retire || pc_en) errors = errors + 1;
        @(posedge clk);
        #1;
        if (!halted || retire || pc_en) errors = errors + 1;

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
