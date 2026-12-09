; Unsigned compare across 0x7F and 0x80.
        LDI R0, 0x7F
        LDI R1, 0x80
        CMP R0, R1
        BCC LESS
        JMP FAIL
LESS:   CMP R1, R0
        BCS GREATER
        JMP FAIL
GREATER: HLT
FAIL:   LDI R7, 0xEE
        HLT
