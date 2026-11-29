; D09 — Data Memory Read and Write
; Category: Memory & I/O · Difficulty: Easy
; Purpose: store two values at two data-memory addresses, read them back and
;          show the second read on the LEDs.
; Expected: LEDs = 0x7E; DMEM[0x20] = 0x3C, DMEM[0x21] = 0x7E.
        LDI  R1, 0x20   ; first address
        LDI  R2, 0x3C   ; first value
        ST   [R1], R2
        LD   R3, [R1]   ; read back 0x3C
        CMP  R3, R2
        BEQ  M1OK
        LDI  R4, 0x5A   ; readback mismatch marker (should not happen)
        OUT  0x02, R4
M1OK:   LDI  R2, 0x7E   ; second value
        LDI  R1, 0x21   ; second address
        ST   [R1], R2
        LD   R3, [R1]
        OUT  0x02, R3   ; LEDs = 0x7E
        HLT
