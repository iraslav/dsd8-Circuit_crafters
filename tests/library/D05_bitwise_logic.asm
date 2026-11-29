; D05 — Bitwise AND, OR and XOR
; Category: Logic & Shifts · Difficulty: Easy
; Purpose: apply all three bitwise operations to the same operand pair and
;          leave the XOR result on the LEDs.
; Expected: AND -> 0x00, OR -> 0xFF, XOR -> 0xFF; LEDs = 0xFF.
        LDI  R1, 0xF0
        LDI  R2, 0x0F
        AND  R3, R1, R2 ; 0xF0 & 0x0F = 0x00
        OR   R4, R1, R2 ; 0xF0 | 0x0F = 0xFF
        XOR  R5, R1, R2 ; 0xF0 ^ 0x0F = 0xFF
        OUT  0x02, R5   ; LEDs = 0xFF
        HLT
