; Store/load at DMEM addresses 0x00 and 0xFF.
        LDI R0, 0
        LDI R1, 0xA5
        ST [R0], R1
        LD R2, [R0]
        LDI R0, 0xFF
        LDI R1, 0x5A
        ST [R0], R1
        LD R3, [R0]
        HLT
