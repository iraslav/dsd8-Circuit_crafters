; ST [R3], R3 uses the same register as address and data.
        LDI R3, 0xA5
        ST [R3], R3
        LD R4, [R3]
        HLT
