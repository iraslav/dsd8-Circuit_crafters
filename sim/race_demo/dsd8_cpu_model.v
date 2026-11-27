// dsd8_cpu_model.v -- REVIEW/DEMONSTRATION MODEL (Bug #3 race demo ONLY) (not part of the graded design).
//
// A behavioural dsd8_cpu stand-in whose `retire`/`retire_*` are REGISTERED
// (valid the cycle after commit) -- the style the control_unit skeleton's
// `output reg` ports suggest. Architecturally correct, but its retire timing
// triggers the Bug #3 file-closing race in the instructor's frozen harness
// for programs whose total cycle count is even. It exists solely so
// scripts/run_hlt_race_demo.py can demonstrate the race before/after the
// one-line harness fix. It is never instantiated by the graded design.

module dsd8_cpu (  // substitutes the real dsd8_cpu ONLY inside the Bug #3 race demo
    input  wire        clk,
    input  wire        rst_n,
    output wire [8:0]  imem_addr,
    input  wire [15:0] imem_data,
    output wire [7:0]  io_port,
    output wire [7:0]  io_wdata,
    input  wire [7:0]  io_rdata,
    output wire        io_rd,
    output wire        io_wr,
    input  wire        io_ready,
    output wire        halted,
    output wire        retire,
    output wire [8:0]  retire_pc,
    output wire [15:0] retire_ir,
    output wire        retire_rf_we,
    output wire [2:0]  retire_rf_addr,
    output wire [7:0]  retire_rf_data,
    output wire        retire_mem_we,
    output wire [7:0]  retire_mem_addr,
    output wire [7:0]  retire_mem_data,
    output wire [3:0]  retire_flags
);
    reg [8:0] pc_r;
    reg [7:0] regs [0:7];
    reg [3:0] flg_r;        // {Z,N,C,V}
    reg       halt_r;
    reg [7:0] dmem [0:255];
    integer j;

    // R16: data memory starts zeroed
    initial begin : dmem_zero
        for (j = 0; j < 256; j = j + 1) dmem[j] = 8'h00;
    end

    wire [15:0] ir     = imem_data;
    wire [3:0]  opcode = ir[15:12];
    wire [2:0]  fa     = ir[11:9];
    wire [2:0]  fb     = ir[8:6];
    wire [2:0]  fc     = ir[5:3];
    wire [7:0]  imm8   = ir[7:0];
    wire [8:0]  addr9  = ir[8:0];
    wire        io_dir = ir[8];

    wire running = rst_n && !halt_r;
    wire is_io   = (opcode == 4'hE);
    wire commit  = running && !(is_io && !io_ready);   // I/O wait stretch

    // {V,C,N,Z,result} -- single 9-bit adder, spec 2.3 semantics
    function [11:0] alu_op;
        input [3:0] op;
        input [7:0] a, b;
        reg [8:0] t; reg [7:0] res; reg c, v;
        begin
            c = 1'b0; v = 1'b0; res = 8'h00;
            case (op)
                4'h4:   begin t = {1'b0,a} + {1'b0,b};               res = t[7:0]; c = t[8]; v = (a[7]==b[7]) && (res[7]!=a[7]); end
                4'h5,
                4'hB:   begin t = {1'b0,a} + {1'b0,~b} + 9'h1;       res = t[7:0]; c = t[8]; v = (a[7]!=b[7]) && (res[7]!=a[7]); end
                4'h6:   res = a & b;
                4'h7:   res = a | b;
                4'h8:   res = a ^ b;
                4'h9:   begin res = {a[6:0], 1'b0}; c = a[7]; end
                4'hA:   begin res = {1'b0, a[7:1]}; c = a[0]; end
                default: res = 8'h00;
            endcase
            alu_op = {v, c, res[7], res == 8'h00, res};
        end
    endfunction

    wire is_alu = (opcode >= 4'h4) && (opcode <= 4'hB);
    wire [11:0] alu_r     = is_alu ? alu_op(opcode, regs[fb], regs[fc]) : 12'h0;
    wire [3:0]  alu_zncv  = alu_r[11:8];

    wire is_ldi = (opcode == 4'h1);
    wire is_ld  = (opcode == 4'h2);
    wire is_st  = (opcode == 4'h3);
    wire is_in  = is_io && !io_dir;
    wire is_out = is_io &&  io_dir;
    wire is_hlt = (opcode == 4'hF);

    wire [7:0] dmem_rdata = dmem[regs[fb]];
    wire        c_rf_we   = is_ldi | is_ld | (is_alu && opcode != 4'hB) | is_in;
    wire [7:0]  c_rf_data = is_ldi ? imm8 : is_ld ? dmem_rdata : is_in ? io_rdata : alu_r[7:0];
    wire [3:0]  c_flags   = is_alu ? alu_zncv : flg_r;

    reg cond_took;
    always @* begin
        case (fa)
            3'b000:  cond_took =  flg_r[3];   // BEQ
            3'b001:  cond_took = ~flg_r[3];   // BNE
            3'b010:  cond_took =  flg_r[1];   // BCS
            3'b011:  cond_took = ~flg_r[1];   // BCC
            3'b100:  cond_took =  flg_r[2];   // BMI
            3'b101:  cond_took = ~flg_r[2];   // BPL
            3'b110:  cond_took =  flg_r[0];   // BVS
            default: cond_took = ~flg_r[0];   // BVC
        endcase
    end
    wire branch  = (opcode == 4'hC) || ((opcode == 4'hD) && cond_took);
    wire [8:0] pc_next = branch ? addr9 : pc_r + 9'h1;

    assign imem_addr = pc_r;
    assign io_port   = imm8;
    assign io_wdata  = regs[fa];
    assign io_rd     = running && is_in;
    assign io_wr     = running && is_out;
    assign halted    = halt_r;

    // REGISTERED retire outputs: valid the cycle AFTER the commit edge --
    // this timing is what exposes the frozen harness's file-closing race.
    reg        r_retire;
    reg [8:0]  r_pc;
    reg [15:0] r_ir;
    reg        r_rf_we;
    reg [2:0]  r_rf_addr;
    reg [7:0]  r_rf_data;
    reg        r_mem_we;
    reg [7:0]  r_mem_addr, r_mem_data;
    reg [3:0]  r_flags;

    assign retire          = r_retire;
    assign retire_pc       = r_pc;
    assign retire_ir       = r_ir;
    assign retire_rf_we    = r_rf_we;
    assign retire_rf_addr  = r_rf_we ? r_rf_addr : 3'h0;
    assign retire_rf_data  = r_rf_we ? r_rf_data : 8'h0;
    assign retire_mem_we   = r_mem_we;
    assign retire_mem_addr = r_mem_we ? r_mem_addr : 8'h0;
    assign retire_mem_data = r_mem_we ? r_mem_data : 8'h0;
    assign retire_flags    = r_flags;

    integer k;
    always @(posedge clk) begin
        if (!rst_n) begin
            pc_r <= 9'h0; flg_r <= 4'h0; halt_r <= 1'b0;
            r_retire <= 1'b0;
            for (k = 0; k < 8; k = k + 1) regs[k] <= 8'h00;
        end else if (commit) begin
            pc_r   <= pc_next;
            if (c_rf_we) regs[fa] <= c_rf_data;
            if (is_st)   dmem[regs[fb]] <= regs[fa];
            if (is_alu)  flg_r <= alu_zncv;
            if (is_hlt)  halt_r <= 1'b1;
            r_retire   <= 1'b1;
            r_pc       <= pc_r;
            r_ir       <= ir;
            r_rf_we    <= c_rf_we;
            r_rf_addr  <= fa;
            r_rf_data  <= c_rf_data;
            r_mem_we   <= is_st;
            r_mem_addr <= regs[fb];
            r_mem_data <= regs[fa];
            r_flags    <= c_flags;
        end else begin
            r_retire <= 1'b0;
        end
    end
endmodule
