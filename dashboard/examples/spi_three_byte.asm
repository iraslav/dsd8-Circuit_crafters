; Send three different bytes. Read every reply before starting the next frame
; because the SPI master has a single-byte receive buffer.
        LDI R7, 0x02
        LDI R0, 0xA6
        OUT 0x52, R0
WAIT_ONE:
        IN R6, 0x51
        AND R6, R6, R7
        BEQ WAIT_ONE
        IN R1, 0x53

        LDI R0, 0x5A
        OUT 0x52, R0
WAIT_TWO:
        IN R6, 0x51
        AND R6, R6, R7
        BEQ WAIT_TWO
        IN R2, 0x53

        LDI R0, 0xC3
        OUT 0x52, R0
WAIT_THREE:
        IN R6, 0x51
        AND R6, R6, R7
        BEQ WAIT_THREE
        IN R3, 0x53
        OUT 0x02, R3
        HLT
