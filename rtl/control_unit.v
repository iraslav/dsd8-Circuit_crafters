// control_unit.v -- the FSM that sequences every instruction
// Owner: member C -- this is YOUR module; you are individually examined
// on it at the oral defence, and it is the heart of your microarchitecture
// choice (Section 4.3).
// Spec: Section 6. Port list is FROZEN.
//
// Multi-cycle implementation: FETCH holds the current PC while the
// instruction word is available, then EXECUTE commits it. I/O remains
// in EXECUTE until io_ready is asserted.
//
// What every implementation must guarantee, regardless of style
// (Section 8.2, R22): instructions retire in program order, and
// `retire` pulses exactly once per retired instruction -- never zero,
// never twice.

module control_unit ( 
    input  wire       clk,
    input  wire       rst_n,
    input  wire [3:0] opcode,
    input  wire [2:0] cond,
    input  wire [3:0] flags,      // {Z,N,C,V}
    input  wire       io_ready,
    output reg        pc_en,
    output reg        pc_load,
    output reg        rf_we,
    output reg        mem_we,
    output reg        io_rd,
    output reg        io_wr,
    output reg        flags_we,
    output reg  [1:0] wb_sel,     // 0=ALU 1=DMEM 2=imm8 3=io_rdata
    output reg        halted,
    output reg        retire
);

    localparam [1:0] FETCH   = 2'b00;
    localparam [1:0] EXECUTE = 2'b01;
    localparam [1:0] HALT    = 2'b10;

    reg [1:0] state;
    reg [1:0] next_state;
    reg       branch_taken;
    wire      io_instruction = (opcode == 4'hE);
    wire      instruction_done = (state == EXECUTE)
                              && rst_n
                              && (!io_instruction || io_ready);

    always @(posedge clk) begin
        if (!rst_n) state <= FETCH;
        else        state <= next_state;
    end

    always @* begin
        next_state = state;
        case (state)
            FETCH:   next_state = EXECUTE;
            EXECUTE: begin
                if (opcode == 4'hF) next_state = HALT;
                else if (io_instruction && !io_ready) next_state = EXECUTE;
                else next_state = FETCH;
            end
            HALT:    next_state = HALT;
            default: next_state = FETCH;
        endcase
    end

    always @* begin
        branch_taken = 1'b0;
        case (cond)
            3'b000: branch_taken = flags[3];
            3'b001: branch_taken = ~flags[3];
            3'b010: branch_taken = flags[1];
            3'b011: branch_taken = ~flags[1];
            3'b100: branch_taken = flags[2];
            3'b101: branch_taken = ~flags[2];
            3'b110: branch_taken = flags[0];
            3'b111: branch_taken = ~flags[0];
            default: branch_taken = 1'b0;
        endcase
    end

    always @* begin
        pc_en    = 1'b0;
        pc_load  = 1'b0;
        rf_we    = 1'b0;
        mem_we   = 1'b0;
        io_rd    = 1'b0;
        io_wr    = 1'b0;
        flags_we = 1'b0;
        wb_sel   = 2'b00;
        halted   = (state == HALT);
        retire   = instruction_done;

        if (state == EXECUTE && rst_n) begin
            if (io_instruction) begin
                io_rd = 1'b1;
                io_wr = 1'b1;
            end

            if (instruction_done) begin
                if (opcode != 4'hF) pc_en = 1'b1;

                case (opcode)
                    4'h1: begin
                        rf_we  = 1'b1;
                        wb_sel = 2'b10;
                    end
                    4'h2: begin
                        rf_we  = 1'b1;
                        wb_sel = 2'b01;
                    end
                    4'h3: mem_we = 1'b1;
                    4'h4, 4'h5, 4'h6, 4'h7,
                    4'h8, 4'h9, 4'hA: begin
                        rf_we    = 1'b1;
                        flags_we = 1'b1;
                        wb_sel   = 2'b00;
                    end
                    4'hB: flags_we = 1'b1;
                    4'hC: pc_load = 1'b1;
                    4'hD: pc_load = branch_taken;
                    4'hE: begin
                        rf_we  = 1'b1;
                        wb_sel = 2'b11;
                    end
                    default: begin
                    end
                endcase
            end
        end
    end

endmodule
