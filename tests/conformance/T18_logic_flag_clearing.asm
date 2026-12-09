; Logical operations set Z/N from result and clear C/V.
        LDI R0, 0xF0
        LDI R1, 0x0F
        SUB R2, R0, R1
        AND R3, R0, R1
        OR R3, R0, R1
        XOR R3, R0, R0
        LDI R0, 0x80
        AND R3, R0, R0
        HLT
