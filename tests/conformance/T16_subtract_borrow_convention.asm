; SUB carry is one exactly when no borrow occurred.
        LDI R0, 1
        LDI R1, 2
        SUB R2, R0, R1
        SUB R2, R1, R0
        HLT
