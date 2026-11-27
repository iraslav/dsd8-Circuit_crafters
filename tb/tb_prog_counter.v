// tb_prog_counter.v -- self-checking unit testbench for rtl/prog_counter.v
// Pattern per tb/README.md: drive the DUT, compute the expected PC
// independently in a shadow variable, count mismatches, print exactly one
// verdict line for scripts/run_unit_tests.py.
//
// Covers (Section 2.5, R6-R7):
//   - synchronous reset to 0x000
//   - increment when pc_en=1 / pc_load=0
//   - hold when pc_en=0 (the HLT / I/O-stall behaviour)
//   - load of branch_addr when pc_en=1 / pc_load=1
//   - 9-bit wrap: 0x1FF + 1 -> 0x000

`timescale 1ns/1ps

module tb_prog_counter;

    reg        clk;
    reg        rst_n;
    reg        pc_en;
    reg        pc_load;
    reg  [8:0] branch_addr;
    wire [8:0] pc;

    integer errors;

    prog_counter dut (
        .clk(clk), .rst_n(rst_n),
        .pc_en(pc_en), .pc_load(pc_load),
        .branch_addr(branch_addr), .pc(pc)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    // shadow model: independent statement of Section 2.5
    reg [8:0] exp_pc;

    // one clock edge with the given inputs; compare DUT against the shadow
    task step(input en, input load, input [8:0] addr, input [127:0] label);
        begin
            pc_en       = en;
            pc_load     = load;
            branch_addr = addr;
            @(posedge clk);
            #1;
            exp_pc = en ? (load ? addr : (exp_pc + 9'h001)) : exp_pc;
            if (pc !== exp_pc) begin
                errors = errors + 1;
                $display("  MISMATCH (%0s): pc=%03h expected=%03h", label, pc, exp_pc);
            end
        end
    endtask

    initial begin
        errors = 0;
        rst_n = 1'b0; pc_en = 1'b0; pc_load = 1'b0; branch_addr = 9'h000;
        exp_pc = 9'h000;
        repeat (3) @(posedge clk);
        #1;
        rst_n = 1'b1;
        exp_pc = 9'h000;
        if (pc !== exp_pc) begin
            errors = errors + 1;
            $display("  MISMATCH (reset): pc=%03h expected=000", pc);
        end

        step(1, 0, 9'h000, "inc1");
        step(1, 0, 9'h000, "inc2");
        step(1, 0, 9'h000, "inc3");           // pc = 3
        step(0, 0, 9'h000, "hold1");          // pc_en=0: hold (HLT/stall)
        step(0, 0, 9'h000, "hold2");
        step(1, 1, 9'h1F0, "load 1F0");       // branch
        step(1, 0, 9'h000, "inc after load");
        step(1, 1, 9'h1FF, "load 1FF");       // top of memory
        step(1, 0, 9'h000, "wrap 1FF->000");  // 9-bit wrap
        step(1, 1, 9'h123, "load mid");
        step(0, 1, 9'h045, "hold beats load");// pc_en=0: pc_load ignored

        if (errors == 0) $display("TESTBENCH: PASS");
        else             $display("TESTBENCH: FAIL (%0d errors)", errors);
        $finish;
    end

endmodule
