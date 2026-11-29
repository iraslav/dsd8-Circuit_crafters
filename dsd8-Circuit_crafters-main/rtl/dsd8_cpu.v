// dsd8_cpu.v -- the processor core: fetch, decode, execute, writeback
// Owner: shared (whole team integrates this together)
// Spec: Section 5.2. Port list is FROZEN -- tb_dsd8.v binds to these
// exact names to extract the execution trace (Section 8.3). Renaming
// any of them means the harness will not compile against your design.
//
// retire_* are not debug decoration -- they are how your processor is
// graded (Section 8.2). Get them right early.
//
// MICROARCHITECTURE: single-cycle with an I/O wait stretch (see
// control_unit.v for the full justification). One instruction commits
// per clock cycle; IN/OUT stretch while io_ready is low, with the I/O
// request held stable and no architectural state changing (R19-R21).
//
// TRACE FIELD CONVENTIONS (match tools/dsd8sim.py exactly -- verified
// against the golden traces, not assumed):
//   - retire_rf_addr / retire_rf_data are ZERO when retire_rf_we = 0
//     (e.g. CMP, ST, OUT, branches) -- the golden trace does not leak
//     the register number or value of a non-writing instruction;
//   - retire_mem_addr / retire_mem_data are ZERO when retire_mem_we = 0;
//   - retire_flags shows the flags AFTER the instruction: for the eight
//     flag-setting ALU opcodes that is the ALU's new flag outputs (the
//     flags register updates at the same clock edge), for everything
//     else it is the unchanged architectural flags.
//
// Register operand routing (R18, §6.3 -- "write it on a card"):
//   read port 1 = rs1 for EVERY register-operand instruction;
//   read port 2 = rs2 for R-type, rd for ST/OUT (the stored/data field);
//   write address = rd (LDI/LD/R-type/IN), none for ST/OUT/CMP.
// So the LD/ST address comes off port 1, the ST/OUT data off port 2.

module dsd8_cpu (
    input  wire        clk,
    input  wire        rst_n,

    // ---- instruction fetch interface ----
    output wire [8:0]  imem_addr,   // program counter
    input  wire [15:0] imem_data,   // instruction word, valid combinationally

    // ---- I/O bus (Section 7) ----
    output wire [7:0]  io_port,     // port number from IR[7:0]
    output wire [7:0]  io_wdata,    // data for OUT
    input  wire [7:0]  io_rdata,    // data for IN
    output wire        io_rd,       // asserted for one access during IN
    output wire        io_wr,       // asserted for one access during OUT
    input  wire        io_ready,    // peripheral ready; low stalls the CPU

    // ---- status and trace ----
    output wire        halted,
    output wire        retire,          // one pulse per retired instruction
    output wire [8:0]  retire_pc,       // PC of the instruction just retired
    output wire [15:0] retire_ir,       // its instruction word
    output wire        retire_rf_we,    // did it write a register?
    output wire [2:0]  retire_rf_addr,
    output wire [7:0]  retire_rf_data,
    output wire        retire_mem_we,   // did it write data memory?
    output wire [7:0]  retire_mem_addr,
    output wire [7:0]  retire_mem_data,
    output wire [3:0]  retire_flags     // {Z,N,C,V} after the instruction
);

    // ---- fetch ----
    wire [8:0]  pc;
    wire [15:0] ir = imem_data;
    assign imem_addr = pc;

    // ---- decode (all fields extracted unconditionally) ----
    wire [3:0]  opcode;
    wire [2:0]  dec_rd, dec_rs1, dec_rs2, cond;
    wire [7:0]  imm8, dec_port;
    wire [8:0]  addr9;
    wire        io_dir;

    instr_decoder u_dec (
        .instr (ir),
        .opcode(opcode),
        .rd    (dec_rd),
        .rs1   (dec_rs1),
        .rs2   (dec_rs2),
        .imm8  (imm8),
        .addr9 (addr9),
        .cond  (cond),
        .port  (dec_port),
        .io_dir(io_dir)
    );

    wire is_alu = (opcode >= 4'h4) && (opcode <= 4'hB);
    wire is_io  = (opcode == 4'hE);

    // ---- control ----
    wire        cu_pc_en, cu_pc_load, cu_rf_we, cu_mem_we;
    wire        cu_io_rd, cu_io_wr, cu_flags_we;
    wire [1:0]  cu_wb_sel;
    wire [3:0]  flags_q;   // {Z,N,C,V} architectural state
    reg  [7:0]  wb_data;

    control_unit u_cu (
        .clk     (clk),
        .rst_n   (rst_n),
        .opcode  (opcode),
        .cond    (cond),
        .flags   (flags_q),
        .io_ready(io_ready),
        .pc_en   (cu_pc_en),
        .pc_load (cu_pc_load),
        .rf_we   (cu_rf_we),
        .mem_we  (cu_mem_we),
        .io_rd   (cu_io_rd),
        .io_wr   (cu_io_wr),
        .flags_we(cu_flags_we),
        .wb_sel  (cu_wb_sel),
        .halted  (halted),
        .retire  (retire)
    );

    // control_unit cannot see io_dir (frozen port list): it signals "an I/O
    // access is requested" on io_rd/io_wr; direction is applied here.
    wire io_access = cu_io_rd | cu_io_wr;
    assign io_rd = io_access & ~io_dir;   // IN
    assign io_wr = io_access &  io_dir;   // OUT

    // OUT must not write a register; suppress the control unit's IO
    // writeback enable for OUT here.
    wire rf_we_q = cu_rf_we & ~(is_io & io_dir);

    // ---- program counter ----
    prog_counter u_pc (
        .clk        (clk),
        .rst_n      (rst_n),
        .pc_en      (cu_pc_en),
        .pc_load    (cu_pc_load),
        .branch_addr(addr9),
        .pc         (pc)
    );

    // ---- register file: R18 operand routing (see header) ----
    wire [2:0] rf_ra1 = dec_rs1;                      // rs1 everywhere
    wire [2:0] rf_ra2 = is_alu ? dec_rs2 : dec_rd;    // rs2 / rd(data)
    wire [7:0] rf_rd1, rf_rd2;

    register_file u_rf (
        .clk (clk),
        .rst_n(rst_n),
        .ra1 (rf_ra1),
        .ra2 (rf_ra2),
        .rd1 (rf_rd1),
        .rd2 (rf_rd2),
        .we  (rf_we_q),
        .wa  (dec_rd),
        .wd  (wb_data)
    );

    // ---- ALU / flags ----
    wire [7:0] alu_result;
    wire alu_z, alu_n, alu_c, alu_v;

    alu u_alu (
        .a     (rf_rd1),
        .b     (rf_rd2),
        .op    (opcode),
        .result(alu_result),
        .flag_z(alu_z),
        .flag_n(alu_n),
        .flag_c(alu_c),
        .flag_v(alu_v)
    );

    flags_reg u_flags (
        .clk     (clk),
        .rst_n   (rst_n),
        .flags_we(cu_flags_we),
        .flags_in({alu_z, alu_n, alu_c, alu_v}),
        .flags_out(flags_q)
    );

    // ---- data memory ----
    wire [7:0] dmem_rdata;

    data_memory u_dmem (
        .clk  (clk),
        .addr (rf_rd1),        // LD/ST address = rs1 value (port 1, R18)
        .we   (cu_mem_we),
        .wdata(rf_rd2),        // ST data = rd-field value (port 2, R18)
        .rdata(dmem_rdata)
    );

    // ---- write-back mux (Section 6.2) ----
    always @(*) begin
        case (cu_wb_sel)
            2'b00:   wb_data = alu_result;
            2'b01:   wb_data = dmem_rdata;
            2'b10:   wb_data = imm8;
            default: wb_data = io_rdata;   // 2'b11
        endcase
    end

    // ---- I/O bus interface ----
    assign io_port  = dec_port;    // IR[7:0]; same bits as imm8
    assign io_wdata = rf_rd2;      // OUT source = rd-field value (port 2, R18)

    // ---- trace outputs ----
    assign retire_pc      = pc;    // during commit, pc is the retiring instruction
    assign retire_ir      = ir;
    assign retire_rf_we   = rf_we_q;
    assign retire_rf_addr = rf_we_q ? dec_rd : 3'b000;
    assign retire_rf_data = rf_we_q ? wb_data : 8'h00;
    assign retire_mem_we   = cu_mem_we;
    assign retire_mem_addr = cu_mem_we ? rf_rd1 : 8'h00;   // rs1 = address
    assign retire_mem_data = cu_mem_we ? rf_rd2 : 8'h00;   // rd  = data
    // flags AFTER this instruction: the ALU's new flags when they are being
    // written this cycle, otherwise the unchanged architectural flags.
    assign retire_flags    = cu_flags_we ? {alu_z, alu_n, alu_c, alu_v} : flags_q;

endmodule
