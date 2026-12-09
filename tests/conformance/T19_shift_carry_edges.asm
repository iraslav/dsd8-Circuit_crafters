; SHL captures the outgoing MSB; SHR captures the outgoing LSB.
        LDI R0, 0x81
        SHL R1, R0
        SHR R2, R0
        HLT
