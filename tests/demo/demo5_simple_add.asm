; demo5_simple_add.asm -- the minimal learning example
; R3 = 10 + 20 = 30 (0x1E), shown on the LEDs.
; Verified with tools/dsd8asm.py + tools/dsd8sim.py: 5 instructions,
; flags all zero (no carry, no overflow, non-zero result).

        LDI  R1, 10
        LDI  R2, 20
        ADD  R3, R1, R2
        OUT  0x02, R3   ; LEDs = 30 = 0x1E
        HLT
