; Construct signed right shift using SHR, BMI and OR.
        LDI R0, 0x80
        LDI R5, 0
        CMP R0, R5
        BMI NEGATIVE
        SHR R2, R0
        JMP CHECK_POS
NEGATIVE: SHR R2, R0
        LDI R3, 0x80
        OR R2, R2, R3
CHECK_POS: LDI R0, 0x7F
        SHR R4, R0
        HLT
