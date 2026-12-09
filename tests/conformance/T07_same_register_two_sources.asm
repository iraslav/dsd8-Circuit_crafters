; Same register drives both ALU source ports.
        LDI R2, 0x35
        ADD R1, R2, R2
        HLT
