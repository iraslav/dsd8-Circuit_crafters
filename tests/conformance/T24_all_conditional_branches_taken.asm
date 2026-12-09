; Locally authored branch condition regression.
        LDI R0, 0
        LDI R1, 1
        LDI R2, 0x80
        LDI R3, 1
CMP R0, R0
        BEQ T0
        JMP FAIL
T0: NOP
CMP R0, R1
        BNE T1
        JMP FAIL
T1: NOP
CMP R1, R0
        BCS T2
        JMP FAIL
T2: NOP
CMP R0, R1
        BCC T3
        JMP FAIL
T3: NOP
CMP R0, R1
        BMI T4
        JMP FAIL
T4: NOP
CMP R1, R0
        BPL T5
        JMP FAIL
T5: NOP
CMP R2, R3
        BVS T6
        JMP FAIL
T6: NOP
CMP R1, R0
        BVC T7
        JMP FAIL
T7: NOP
        HLT
FAIL:   LDI R7, 0xEE
        HLT
