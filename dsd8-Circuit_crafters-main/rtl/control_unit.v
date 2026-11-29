// control_unit.v -- sequencing for a single-cycle DSD-8 core
// Owner: member C -- this is YOUR module; you are individually examined
// on it at the oral defence, and it is the heart of your microarchitecture
// choice (Section 4.3).
// Spec: Section 6. Port list is FROZEN.
//
// MICROARCHITECTURE CHOICE (Section 4.3 allows single-cycle, multi-cycle
// or pipelined; recorded for the design report):
//   This implementation is SINGLE-CYCLE with an I/O wait stretch. Every
//   instruction commits in exactly one clock cycle, except IN/OUT, which
//   stretch for as long as io_ready is low. Rationale:
//   - one retire pulse per instruction, in program order (R22), falls out
//     of the structure instead of being engineered;
//   - "no architectural state changes during an I/O stall" (Section 7.1)
//     is trivially true: pc_en/rf_we/mem_we/flags_we are all gated by the
//     same commit signal, while the IO request (io_rd/io_wr + port/data)
//     is held stable for the whole wait (R20);
//   - every instruction's cycle count is deterministic: 1 cycle, plus
//     stall cycles only for IN/OUT -- easy to defend at the oral.
//
// Frozen-port note: the port list has no io_dir input, so this module
// cannot distinguish IN from OUT. io_rd and io_wr both assert for any
// I/O access ("an access is requested"); dsd8_cpu applies the direction
// bit (instr[8]) when driving the bus and suppresses the register write
// for OUT. Documented here because it looks odd on its own.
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

    // ---- opcode classification (Section 3, Appendix A) ----
    wire is_ldi = (opcode == 4'h1);
    wire is_ld  = (opcode == 4'h2);
    wire is_st  = (opcode == 4'h3);
    wire is_alu = (opcode >= 4'h4) && (opcode <= 4'hB);  // ADD..CMP: set flags
    wire is_cmp = (opcode == 4'hB);
    wire is_jmp = (opcode == 4'hC);
    wire is_br  = (opcode == 4'hD);
    wire is_io  = (opcode == 4'hE);
    wire is_hlt = (opcode == 4'hF);

    // ---- branch condition decode (Section 3.3): branches test the
    // CURRENT flags and never modify them ----
    reg cond_met;
    always @(*) begin
        case (cond)
            3'b000:  cond_met =  flags[3];  // BEQ: Z
            3'b001:  cond_met = ~flags[3];  // BNE
            3'b010:  cond_met =  flags[1];  // BCS: C
            3'b011:  cond_met = ~flags[1];  // BCC
            3'b100:  cond_met =  flags[2];  // BMI: N
            3'b101:  cond_met = ~flags[2];  // BPL
            3'b110:  cond_met =  flags[0];  // BVS: V
            default: cond_met = ~flags[0];  // BVC
        endcase
    end

    wire running = rst_n && !halted;
    wire io_wait = is_io && !io_ready;   // request outstanding, peripheral busy
    wire commit  = running && !io_wait;  // instruction completes this cycle

    // ---- control outputs (combinational; every output assigned on every
    // path -- no inferred latches) ----
    always @(*) begin
        pc_en    = 1'b0;
        pc_load  = 1'b0;
        rf_we    = 1'b0;
        mem_we   = 1'b0;
        io_rd    = 1'b0;
        io_wr    = 1'b0;
        flags_we = 1'b0;
        wb_sel   = 2'b00;
        retire   = 1'b0;
        if (running) begin
            // the I/O request (plus port/data, driven by dsd8_cpu) is held
            // stable for the entire wait -- R20
            io_rd = is_io;
            io_wr = is_io;
            if (commit) begin
                pc_en    = 1'b1;
                pc_load  = is_jmp || (is_br && cond_met);
                // covers IN too; dsd8_cpu suppresses this for OUT (io_dir=1)
                rf_we    = is_ldi || is_ld || (is_alu && !is_cmp) || is_io;
                mem_we   = is_st;
                flags_we = is_alu;
                wb_sel   = is_ld  ? 2'b01
                         : is_ldi ? 2'b10
                         : is_io  ? 2'b11
                         :          2'b00;
                retire   = 1'b1;
            end
        end
    end

    // ---- HLT: freeze the machine from the cycle after HLT commits ----
    // halted is registered so the HLT instruction itself still retires
    // (exactly one pulse) and the trace keeps program order (R22).
    always @(posedge clk) begin
        if (!rst_n) begin
            halted <= 1'b0;
        end else if (commit && is_hlt) begin
            halted <= 1'b1;
        end
    end

endmodule
