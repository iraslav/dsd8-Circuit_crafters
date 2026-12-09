; IN/OUT leave the flags from CMP unchanged.
        LDI R0, 0x33
        CMP R0, R0
        IN R1, 0x00
        OUT 0x02, R1
        BEQ PASS
        JMP FAIL
PASS:   HLT
FAIL:   LDI R7, 0xEE
        HLT
