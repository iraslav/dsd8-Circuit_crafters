; S06 — shifts: logical SHR, SHL carry, popcount idiom
; ID:        S06
; Purpose:   T19/T20: SHR of 0x80 gives 0x40 (never 0xC0), old bit 0 into C;
;            SHL of 0x80 gives 0x00 with old bit 7 in C and Z set;
;            B.2 popcount idiom counts six bits of 0xB7.
; Input:     register constants
; Expected:  LEDs = 0xA5
        LDI  R1, 1
        LDI  R6, 0
        LDI  R2, 0x80
        SHR  R3, R2      ; 0x40, C=1, N=0 (logical: zero into bit 7)
        LDI  R4, 0x40
        CMP  R3, R4
        BEQ  S1OK
        ADD  R6, R6, R1
S1OK:   SHL  R3, R2      ; 0x00, C=1, Z=1
        BEQ  S2OK
        ADD  R6, R6, R1
S2OK:   BCS  S3OK
        ADD  R6, R6, R1
S3OK:   LDI  R2, 0xB7    ; 1011 0111: six bits set
        LDI  R3, 0
        LDI  R4, 8
        LDI  R5, 1
PL:     SHR  R2, R2      ; old bit 0 lands in C
        BCC  PS
        ADD  R3, R3, R5
PS:     SUB  R4, R4, R5
        BNE  PL
        LDI  R4, 6
        CMP  R3, R4
        BEQ  S4OK
        ADD  R6, R6, R1
S4OK:   LDI  R7, 0
        CMP  R6, R7
        LDI  R5, 0xA5
        OUT  0x02, R5
        BNE  FAIL
        HLT
FAIL:   LDI  R4, 0x50
        OUT  0x02, R4
        ADD  R4, R4, R6
        OUT  0x02, R4
        HLT
