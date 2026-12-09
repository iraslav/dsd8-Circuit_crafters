; Logical SHR shifts zero into bit 7: 0x80 >> 1 = 0x40.
        LDI R0, 0x80
        SHR R1, R0
        HLT
