; Store 42 at data address 0x10, load it back, and display it.
        LDI R0, 0x10
        LDI R1, 42
        ST [R0], R1
        LD R2, [R0]
        OUT 0x02, R2
        HLT
