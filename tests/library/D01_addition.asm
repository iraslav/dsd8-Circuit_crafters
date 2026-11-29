; D01 — Addition of Two Numbers
; Category: Arithmetic · Difficulty: Easy
; Purpose: add two constants and show the sum on the LEDs.
; Expected: LEDs = 0x28 (15 + 25 = 40); flags N=0 C=0 V=0 (result positive,
;           no carry, no signed overflow).
        LDI  R1, 15     ; first number
        LDI  R2, 25     ; second number
        ADD  R3, R1, R2 ; R3 = 15 + 25 = 40 (0x28)
        OUT  0x02, R3   ; LEDs = 0x28
        HLT
