; Subtract 4 from 9, then display 5 on the LEDs.
        LDI R0, 9
        LDI R1, 4
        SUB R2, R0, R1
        OUT 0x02, R2
        HLT
