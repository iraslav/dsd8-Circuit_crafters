; Address comes from R2's contents (0x10), not register index 2.
        LDI R0, 2
        LDI R1, 0xA5
        ST [R0], R1
        LDI R2, 0x10
        LDI R3, 0x5A
        ST [R2], R3
        LD R4, [R2]
        LD R5, [R0]
        HLT
