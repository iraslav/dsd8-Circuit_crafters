; S02 — SUB/CMP borrow convention and flags
; ID:        S02
; Purpose:   C=1 means NO borrow after SUB/CMP (section 2.3.1 trap):
;            CMP 5,5 -> Z=1, C=1, V=0;  CMP 5,3 -> C=1, N=0;  CMP 3,5 -> C=0, N=1, result 0xFE
; Input:     register constants
; Expected:  LEDs = 0xA5 (pass)
        LDI  R1, 1
        LDI  R6, 0
        LDI  R2, 5
        LDI  R3, 5
        CMP  R2, R3      ; 5-5: Z=1, C=1, V=0
        BEQ  K1OK
        ADD  R6, R6, R1
K1OK:   BCS  K2OK
        ADD  R6, R6, R1  ; C=1: no borrow
K2OK:   LDI  R3, 3
        CMP  R2, R3      ; 5-3: Z=0, C=1, N=0
        BCS  K3OK
        ADD  R6, R6, R1
K3OK:   LDI  R2, 3
        LDI  R3, 5       ; restore 5 (K2OK left R3 = 3)
        CMP  R2, R3      ; 3-5: C=0 (borrow), N=1, V=0
        BCC  K4OK
        ADD  R6, R6, R1
K4OK:   BMI  K5OK
        ADD  R6, R6, R1
K5OK:   SUB  R4, R2, R3  ; 3-5 -> R4 = 0xFE, C=0
        BCC  K6OK
        ADD  R6, R6, R1
K6OK:   LDI  R7, 0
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
