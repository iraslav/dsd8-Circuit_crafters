; Read all 256 unwritten DMEM locations; each must be zero.
        LDI R0, 0
        LDI R1, 1
        LDI R2, 0
LOOP:   LD R3, [R0]
        CMP R3, R2
        BNE FAIL
        ADD R0, R0, R1
        BNE LOOP
        HLT
FAIL:   LDI R7, 0xEE
        HLT
