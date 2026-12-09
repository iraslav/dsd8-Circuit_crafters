; Exercises logical operations, both shifts, and initialized/data-memory access.
        LDI  R0, 0xA5
        LDI  R1, 0x5A
        LD   R2, [R0]
        AND  R3, R0, R1
        OR   R4, R0, R1
        XOR  R5, R0, R1
        SHL  R6, R0
        SHR  R7, R0
        ST   [R0], R1
        LD   R2, [R0]
        LDI  R0, 0xFF
        ST   [R0], R0
        LD   R3, [R0]
        HLT
