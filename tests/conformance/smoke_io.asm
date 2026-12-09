; Exercises fast board ports, unmapped ports, and the SLOW_ECHO stall path.
        IN   R0, 0x00
        IN   R1, 0x01
        LDI  R2, 0x5A
        OUT  0x02, R2
        OUT  0x40, R2
        IN   R3, 0x40
        CMP  R2, R3
        BNE  FAIL
        IN   R4, 0x7F
        OUT  0x7F, R2
        HLT
FAIL:   LDI  R5, 0xEE
        HLT
