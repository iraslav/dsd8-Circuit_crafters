; Two branches consume the same flags without changing them.
        LDI R0, 0x44
        CMP R0, R0
        BEQ SECOND
        JMP FAIL
SECOND: BEQ PASS
        JMP FAIL
PASS:   HLT
FAIL:   LDI R7, 0xEE
        HLT
