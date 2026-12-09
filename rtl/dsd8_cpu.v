// dsd8_cpu.v -- the processor core: fetch, decode, execute, writeback
// Owner: shared (whole team integrates this together)
// Spec: Section 5.2. Port list is FROZEN -- tb_dsd8.v binds to these
// exact names to extract the execution trace (Section 8.3). Renaming
// any of them means the harness will not compile against your design.
//
// retire_* are not debug decoration -- they are how your processor is
// graded (Section 8.2). Get them right early.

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

    wire [8:0] pc;
    wire [3:0] opcode;
    wire [2:0] rd, rs1, rs2, cond;
    wire [7:0] imm8, port;
    wire [8:0] addr9;
    wire io_dir;

    wire [7:0] rf_rd1, rf_rd2, rf_wd;
    wire [2:0] rf_ra2;
    wire [7:0] alu_result;
    wire [3:0] flags_out, alu_flags;
    wire [7:0] dmem_rdata;
    wire [7:0] dmem_addr = rf_rd1;
    wire [7:0] dmem_wdata = rf_rd2;

    wire pc_en, pc_load;
    wire cu_rf_we, rf_we;
    wire mem_we, cu_io_rd, cu_io_wr, flags_we;
    wire [1:0] wb_sel;

    assign imem_addr = pc;
    assign rf_ra2 = ((opcode == 4'h3) || (opcode == 4'hE)) ? rd : rs2;

    assign rf_wd = (wb_sel == 2'b00) ? alu_result
                 : (wb_sel == 2'b01) ? dmem_rdata
                 : (wb_sel == 2'b10) ? imm8
                 :                    io_rdata;

    assign rf_we = cu_rf_we && ((opcode != 4'hE) || !io_dir);
    assign io_port = port;
    assign io_wdata = rf_rd2;
    assign io_rd = cu_io_rd && !io_dir;
    assign io_wr = cu_io_wr && io_dir;

    assign retire_pc       = pc;
    assign retire_ir       = imem_data;
    assign retire_rf_we    = rf_we;
    assign retire_rf_addr  = rf_we ? rd : 3'b000;
    assign retire_rf_data  = rf_we ? rf_wd : 8'h00;
    assign retire_mem_we   = mem_we;
    assign retire_mem_addr = mem_we ? dmem_addr : 8'h00;
    assign retire_mem_data = mem_we ? dmem_wdata : 8'h00;
    assign retire_flags    = flags_we ? alu_flags : flags_out;

    prog_counter pc_inst (
        .clk(clk),
        .rst_n(rst_n),
        .pc_en(pc_en),
        .pc_load(pc_load),
        .branch_addr(addr9),
        .pc(pc)
    );

    instr_decoder decoder (
        .instr(imem_data),
        .opcode(opcode),
        .rd(rd),
        .rs1(rs1),
        .rs2(rs2),
        .imm8(imm8),
        .addr9(addr9),
        .cond(cond),
        .port(port),
        .io_dir(io_dir)
    );

    register_file registers (
        .clk(clk),
        .rst_n(rst_n),
        .ra1(rs1),
        .ra2(rf_ra2),
        .rd1(rf_rd1),
        .rd2(rf_rd2),
        .we(rf_we),
        .wa(rd),
        .wd(rf_wd)
    );

    alu alu_inst (
        .a(rf_rd1),
        .b(rf_rd2),
        .op(opcode),
        .result(alu_result),
        .flag_z(alu_flags[3]),
        .flag_n(alu_flags[2]),
        .flag_c(alu_flags[1]),
        .flag_v(alu_flags[0])
    );

    flags_reg flags (
        .clk(clk),
        .rst_n(rst_n),
        .flags_we(flags_we),
        .flags_in(alu_flags),
        .flags_out(flags_out)
    );

    data_memory dmem (
        .clk(clk),
        .addr(dmem_addr),
        .we(mem_we),
        .wdata(dmem_wdata),
        .rdata(dmem_rdata)
    );

    control_unit control (
        .clk(clk),
        .rst_n(rst_n),
        .opcode(opcode),
        .cond(cond),
        .flags(flags_out),
        .io_ready(io_ready),
        .pc_en(pc_en),
        .pc_load(pc_load),
        .rf_we(cu_rf_we),
        .mem_we(mem_we),
        .io_rd(cu_io_rd),
        .io_wr(cu_io_wr),
        .flags_we(flags_we),
        .wb_sel(wb_sel),
        .halted(halted),
        .retire(retire)
    );

endmodule
