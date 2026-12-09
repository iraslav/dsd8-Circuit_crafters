; Walk a one through every DMEM address and read each byte back.
        LDI R0, 0
        LDI R1, 1
        LDI R2, 1
LOOP:   ST [R0], R1
        LD R3, [R0]
        CMP R3, R1
        BNE FAIL
        SHL R1, R1
        BNE NO_RESET
        LDI R1, 1
NO_RESET: ADD R0, R0, R2
        BNE LOOP
        HLT
FAIL:   LDI R7, 0xEE
        HLT
