; HARD: send two bytes. Read each reply before starting the next transfer,
; because the SPI master has a single-byte receive buffer.
        LDI R0, 0xA6
        OUT 0x52, R0
WAIT_FIRST:
        IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ WAIT_FIRST
        IN R1, 0x53
        OUT 0x02, R1

        LDI R0, 0x5A
        OUT 0x52, R0
WAIT_SECOND:
        IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ WAIT_SECOND
        IN R2, 0x53
        OUT 0x02, R2
        HLT
