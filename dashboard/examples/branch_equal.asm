; Compare equal values and take BEQ to the matching path.
        LDI R0, 7
        LDI R1, 7
        CMP R0, R1
        BEQ MATCH
        LDI R2, 0xEE
        JMP DONE
MATCH:  LDI R2, 1
DONE:   OUT 0x02, R2
        HLT
