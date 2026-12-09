; Bubble-sort eight bytes ascending in DMEM[0..7].
        LDI R0, 0
        LDI R1, 9
        ST [R0], R1
        LDI R0, 1
        LDI R1, 3
        ST [R0], R1
        LDI R0, 2
        LDI R1, 7
        ST [R0], R1
        LDI R0, 3
        LDI R1, 1
        ST [R0], R1
        LDI R0, 4
        LDI R1, 8
        ST [R0], R1
        LDI R0, 5
        LDI R1, 2
        ST [R0], R1
        LDI R0, 6
        LDI R1, 6
        ST [R0], R1
        LDI R0, 7
        LDI R1, 4
        ST [R0], R1
        LDI R1, 1
        LDI R4, 7
OUTER:  LDI R2, 0
INNER:  MOV R3, R2
        LD R5, [R3]
        ADD R3, R3, R1
        LD R6, [R3]
        CMP R5, R6
        BCS NO_SWAP
        ST [R2], R6
        ST [R3], R5
NO_SWAP: ADD R2, R2, R1
        CMP R2, R4
        BCC INNER
        SUB R4, R4, R1
        BNE OUTER
        LDI R2, 0
        LDI R4, 8
CHECK:  LD R5, [R2]
        ADD R2, R2, R1
        CMP R2, R4
        BCC CHECK
        HLT
