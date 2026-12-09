; Eight-bit increment loop retires its body exactly 256 times.
        LDI R0, 0
        LDI R1, 1
LOOP:   ADD R0, R0, R1
        BNE LOOP
        HLT
