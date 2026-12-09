; Add 7 and 5, then display 12 on the LEDs.
        LDI R0, 7
        LDI R1, 5
        ADD R2, R0, R1
        OUT 0x02, R2
        HLT
