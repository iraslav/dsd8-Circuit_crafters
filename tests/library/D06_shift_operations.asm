; D06 — Logical Shift Operations
; Category: Logic & Shifts · Difficulty: Easy
; Purpose: shift 0x96 left five times, watching each bit leave through the
;          carry flag, and shift right once (logical: zero into bit 7).
; Expected: LEDs = 0xC0 (the final shifted value);
;           measured flag sequence over the five SHLs: C = 1,0,0,1,0.
        LDI  R1, 0x96   ; 1001 0110
        SHL  R2, R1     ; 0x2C, C=1
        SHL  R2, R2     ; 0x58, C=0
        SHL  R2, R2     ; 0xB0, C=0
        SHL  R2, R2     ; 0x60, C=1
        SHL  R2, R2     ; 0xC0, C=0
        SHR  R3, R1     ; 0x4B, C=0 (logical: zero into bit 7)
        OUT  0x02, R2   ; LEDs = 0xC0
        HLT
