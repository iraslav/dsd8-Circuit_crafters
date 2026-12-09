; Unmapped reads return zero and writes are discarded.
        IN R0, 0x7F
        LDI R1, 0xA5
        OUT 0x7F, R1
        HLT
