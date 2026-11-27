; S01 — ALU addition boundaries and flags
; ID:        S01
; Purpose:   ADD across the carry boundary; Z, C, V per section 2.3:
;            0xFF+0x01 -> 0x00, C=1, Z=1, V=0
;            0x80+0x80 -> 0x00, C=1, Z=1, V=1 (signed overflow)
;            0x7F+0x01 -> 0x80, C=0, N=1, V=1 (signed overflow)
; Input:     constants in registers; no memory or I/O
; Expected:  all six flag checks pass -> LEDs = 0xA5 (any failure: 0x50+n)
        LDI  R1, 1       ; constant 1 / error-count increment
        LDI  R6, 0       ; error count
        LDI  R2, 0xFF
        ADD  R3, R2, R1  ; 0xFF+0x01 -> C=1, Z=1, V=0
        BEQ  C1OK
        ADD  R6, R6, R1  ; Z should be 1 (result 0x00)
C1OK:   BCS  C2OK
        ADD  R6, R6, R1  ; C should be 1
C2OK:   BVC  C3OK
        ADD  R6, R6, R1  ; V should be 0 (opposite-sign operands)
C3OK:   LDI  R2, 0x80
        ADD  R3, R2, R2  ; 0x80+0x80 -> C=1, Z=1, V=1
        BEQ  C4OK
        ADD  R6, R6, R1
C4OK:   BVS  C5OK
        ADD  R6, R6, R1  ; V should be 1
C5OK:   LDI  R2, 0x7F
        ADD  R3, R2, R1  ; 0x7F+0x01 -> C=0, N=1, V=1
        BMI  C6OK
        ADD  R6, R6, R1
C6OK:   BVS  C7OK
        ADD  R6, R6, R1  ; V should be 1
C7OK:   BCC  C8OK
        ADD  R6, R6, R1  ; C should be 0
C8OK:   LDI  R7, 0
        CMP  R6, R7      ; Z=1 iff no errors
        LDI  R5, 0xA5
        OUT  0x02, R5    ; optimistic pass marker (LDI leaves flags alone)
        BNE  FAIL
        HLT              ; LEDs = 0xA5: PASS
FAIL:   LDI  R4, 0x50
        OUT  0x02, R4
        ADD  R4, R4, R6  ; LEDs = 0x50 + error count: FAIL
        OUT  0x02, R4
        HLT
