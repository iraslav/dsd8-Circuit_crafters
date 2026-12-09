; Compare two frames at different SPI clock dividers in one run.
        LDI R4, 0
        OUT 0x50, R4
        LDI R0, 0xA6
        OUT 0x52, R0
WAIT_FAST:
        IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ WAIT_FAST
        IN R1, 0x53

        LDI R4, 3
        OUT 0x50, R4
        LDI R0, 0x5A
        OUT 0x52, R0
WAIT_SLOW:
        IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ WAIT_SLOW
        IN R2, 0x53
        OUT 0x02, R2
        HLT
