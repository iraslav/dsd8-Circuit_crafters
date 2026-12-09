; Add 7 + 5, subtract 5 from the sum, and display the result.
        LDI R0, 7
        LDI R1, 5
        ADD R2, R0, R1
        SUB R3, R2, R1
        OUT 0x02, R3
        HLT
