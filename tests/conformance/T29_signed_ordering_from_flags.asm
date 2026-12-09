; Signed less-than is N != V after CMP; test both orderings.
        LDI R0, 0x80
        LDI R1, 1
        CMP R0, R1
        BVS FIRST_OVF
        BMI LESS
        JMP FAIL
FIRST_OVF: BPL LESS
        JMP FAIL
LESS:   CMP R1, R0
        BVS SECOND_OVF
        BMI FAIL
        JMP GE
SECOND_OVF: BPL FAIL
        JMP GE
GE:     HLT
FAIL:   LDI R7, 0xEE
        HLT
