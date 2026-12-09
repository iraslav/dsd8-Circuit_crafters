; AND 0x0C with 0x0A, then display 0x08 on the LEDs.
        LDI R0, 0x0C
        LDI R1, 0x0A
        AND R2, R0, R1
        OUT 0x02, R2
        HLT
