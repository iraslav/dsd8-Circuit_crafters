; A load must not change flags produced by CMP.
        LDI R0, 0
        CMP R0, R0
        LDI R1, 0x10
        LD R2, [R1]
        BEQ PASS
        JMP FAIL
PASS:   HLT
FAIL:   LDI R7, 0xEE
        HLT
