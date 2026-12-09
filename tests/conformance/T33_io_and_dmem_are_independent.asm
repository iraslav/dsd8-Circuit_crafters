; SLOW_ECHO, timer control/count, and DMEM remain independent.
        LDI R0, 0x10
        LDI R1, 0xA5
        ST [R0], R1
        OUT 0x40, R1
        IN R2, 0x40
        LD R3, [R0]
        LDI R4, 2
        OUT 0x31, R4
        IN R5, 0x30
        HLT
