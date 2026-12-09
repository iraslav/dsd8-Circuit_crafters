; LDI must preserve the equal comparison's Z flag.
        LDI R0, 0x33
        CMP R0, R0
        LDI R1, 0xA5
        BNE FAIL
        BEQ PASS
        JMP FAIL
PASS:   HLT
FAIL:   LDI R7, 0xEE
        HLT
