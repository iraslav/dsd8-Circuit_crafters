; Exercises every conditional branch in both its taken and fall-through cases.
        NOP
        LDI  R0, 0x01
        LDI  R1, 0x02
        LDI  R2, 0x80
        LDI  R3, 0x01
        LDI  R4, 0x7F
        CMP  R0, R0
        BEQ  BEQ_OK
        JMP  FAIL
BEQ_OK: BNE  FAIL
        CMP  R0, R1
        BEQ  FAIL
        BNE  BNE_OK
        JMP  FAIL
BNE_OK: CMP  R1, R0
        BCS  BCS_OK
        JMP  FAIL
BCS_OK: BCC  FAIL
        CMP  R0, R1
        BCS  FAIL
        BCC  BCC_OK
        JMP  FAIL
BCC_OK: CMP  R0, R1
        BMI  BMI_OK
        JMP  FAIL
BMI_OK: BPL  FAIL
        CMP  R1, R0
        BMI  FAIL
        BPL  BPL_OK
        JMP  FAIL
BPL_OK: CMP  R2, R3
        BVS  BVS_OK
        JMP  FAIL
BVS_OK: BVC  FAIL
        CMP  R4, R3
        BVS  FAIL
        BVC  BVC_OK
        JMP  FAIL
BVC_OK: LDI  R7, 0x01
        OUT  0x02, R7
        HLT
FAIL:   LDI  R7, 0xEE
        OUT  0x02, R7
        HLT
