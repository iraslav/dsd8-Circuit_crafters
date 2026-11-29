; D03 — Multiplication Using Repeated Addition
; Category: Arithmetic · Difficulty: Medium
; Purpose: the DSD-8 has no multiply instruction, so 6 x 7 is computed by
;          adding the multiplicand to an accumulator, once per unit of the
;          multiplier (the same algorithm as specification Appendix B.1).
; Expected: LEDs = 0x2A (6 x 7 = 42); loop runs 7 times.
        LDI  R1, 6      ; multiplicand
        LDI  R2, 7      ; multiplier (counts down to zero)
        LDI  R3, 0      ; running product
        LDI  R4, 1      ; the constant 1
LOOP:   LDI  R5, 0
        CMP  R2, R5     ; multiplier reached zero?
        BEQ  DONE
        ADD  R3, R3, R1 ; product += multiplicand
        SUB  R2, R2, R4 ; multiplier -= 1
        JMP  LOOP
DONE:   OUT  0x02, R3   ; LEDs = 42 = 0x2A
        HLT
