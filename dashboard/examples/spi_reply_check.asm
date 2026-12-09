; Send one byte, wait for the reply, then compare it with the expected 0x3C.
; LEDs show 0xA5 for a match or 0xEE when the simulated reply differs.
        LDI R0, 0xA6
        OUT 0x52, R0
POLL:   IN R2, 0x51
        LDI R3, 0x02
        AND R2, R2, R3
        BEQ POLL
        IN R1, 0x53
        LDI R3, 0x3C
        CMP R1, R3
        BEQ MATCH
        LDI R2, 0xEE
        OUT 0x02, R2
        HLT
MATCH:  LDI R2, 0xA5
        OUT 0x02, R2
        HLT
