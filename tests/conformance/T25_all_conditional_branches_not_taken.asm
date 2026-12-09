; Locally authored branch condition regression.
        LDI R0, 0
        LDI R1, 1
        LDI R2, 0x80
        LDI R3, 1
CMP R0, R1
        BEQ FAIL
T0: NOP
CMP R0, R0
        BNE FAIL
T1: NOP
CMP R0, R1
        BCS FAIL
T2: NOP
CMP R1, R0
        BCC FAIL
T3: NOP
CMP R1, R0
        BMI FAIL
T4: NOP
CMP R0, R1
        BPL FAIL
T5: NOP
CMP R1, R0
        BVS FAIL
T6: NOP
CMP R2, R3
        BVC FAIL
T7: NOP
        HLT
FAIL:   LDI R7, 0xEE
        HLT
