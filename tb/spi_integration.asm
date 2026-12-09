; EASY: send one byte, wait until RX is valid, and read the reply.
        LDI R0, 0xA6
        OUT 0x52, R0
POLL:   IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ POLL
        IN R1, 0x53
        HLT
