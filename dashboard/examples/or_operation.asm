; OR 0x04 with 0x09, then display 0x0D on the LEDs.
        LDI R0, 0x04
        LDI R1, 0x09
        OR R2, R0, R1
        OUT 0x02, R2
        HLT
