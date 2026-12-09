; MEDIUM: set a slower SPI clock, exchange one byte, and show the reply on LEDs.
; Divider 3 means each SCLK half-period lasts four processor clock cycles.
        LDI R0, 3
        OUT 0x50, R0
        LDI R0, 0xA6
        OUT 0x52, R0
POLL:   IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ POLL
        IN R1, 0x53
        OUT 0x02, R1
        HLT
