; S10 — integration: multiply by repeated addition (T36 flavour)
; ID:        S10
; Purpose:   full-pipeline integration: loop, flags-driven branches,
;            arithmetic and I/O together. 6 x 7 by repeated addition.
; Input:     multiplicand 6, multiplier 7
; Expected:  product 42 = 0x2A on the LEDs; trace identical to golden
        LDI  R1, 6       ; multiplicand
        LDI  R2, 7       ; multiplier (counts down to zero)
        LDI  R3, 0       ; running product
        LDI  R4, 1       ; constant 1
LOOP:   LDI  R5, 0
        CMP  R2, R5      ; multiplier reached zero?
        BEQ  DONE
        ADD  R3, R3, R1
        SUB  R2, R2, R4
        JMP  LOOP
DONE:   OUT  0x02, R3    ; LEDs = 42 = 0x2A
        HLT
