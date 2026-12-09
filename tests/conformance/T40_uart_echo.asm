; Runner supplies UART RX bytes 41, 42, 5A; echo and verify each.
        LDI R1, 2
        LDI R6, 3
        LDI R7, 1
POLL:   IN R0, 0x22
        AND R2, R0, R1
        BEQ POLL
        IN R3, 0x21
        OUT 0x20, R3
        OUT 0x40, R3
        IN R4, 0x40
        CMP R3, R4
        BNE FAIL
        SUB R6, R6, R7
        BNE POLL
        HLT
FAIL:   LDI R5, 0xEE
        HLT
