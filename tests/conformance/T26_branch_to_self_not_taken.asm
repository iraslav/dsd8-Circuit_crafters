; A taken self-branch cannot escape without external state changes;
; check that a self-targeting branch falls through when false.
        LDI R0, 1
        CMP R0, R0
SELF:   BNE SELF
        LDI R1, 0x5A
        HLT
