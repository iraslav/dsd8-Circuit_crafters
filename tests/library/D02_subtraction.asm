; D02 — Subtraction of Two Numbers
; Category: Arithmetic · Difficulty: Easy
; Purpose: subtract two constants and show the difference on the LEDs.
; Expected: LEDs = 0x20 (50 - 18 = 32); flags N=0 C=1 V=0
;           (C=1 means no borrow: 50 >= 18 unsigned).
        LDI  R1, 50     ; first number
        LDI  R2, 18     ; second number
        SUB  R3, R1, R2 ; R3 = 50 - 18 = 32 (0x20)
        OUT  0x02, R3   ; LEDs = 0x20
        HLT
