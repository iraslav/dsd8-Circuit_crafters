; S03 — R0 is an ordinary writable register; MOV and NOT pseudo-ops
; ID:        S03
; Purpose:   R2 (spec): code assuming R0 reads as zero is incorrect.
;            LDI R0,0x77 then MOV R4,R0 (OR) and NOT R3,R4,Rmask (XOR with 0xFF).
; Input:     register constants
; Expected:  R4 = 0x77 after MOV, R3 = 0x88 after NOT -> LEDs = 0xA5
        LDI  R1, 1
        LDI  R6, 0
        LDI  R0, 0x77    ; write R0 directly
        MOV  R4, R0      ; assembles to OR R4,R0,R0
        LDI  R2, 0x77
        CMP  R4, R2
        BEQ  M1OK
        ADD  R6, R6, R1
M1OK:   LDI  R5, 0xFF    ; the NOT mask
        NOT  R3, R4, R5  ; assembles to XOR R3,R4,R5 -> 0x77 ^ 0xFF = 0x88
        LDI  R2, 0x88
        CMP  R3, R2
        BEQ  M2OK
        ADD  R6, R6, R1
M2OK:   LDI  R7, 0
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
