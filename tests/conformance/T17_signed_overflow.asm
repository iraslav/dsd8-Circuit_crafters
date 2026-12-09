; Signed overflow: 7F+1 overflows; FF+1 does not.
        LDI R0, 0x7F
        LDI R1, 1
        ADD R2, R0, R1
        LDI R0, 0xFF
        ADD R2, R0, R1
        HLT
