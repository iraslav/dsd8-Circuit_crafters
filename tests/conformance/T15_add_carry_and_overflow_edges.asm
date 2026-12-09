; ADD carry, signed overflow and sign boundaries.
        LDI R0, 0xFF
        LDI R1, 1
        ADD R2, R0, R1
        LDI R0, 0x80
        ADD R2, R0, R0
        LDI R0, 0x7F
        ADD R2, R0, R1
        HLT
