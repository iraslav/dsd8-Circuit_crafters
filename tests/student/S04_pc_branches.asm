; S04 — PC control: backward loop branch, forward JMP, fall-through
; ID:        S04
; Purpose:   Bcc taken/not-taken, JMP over a block, and a counted loop that
;            falls through when the counter hits zero (T23/T25 flavour).
; Input:     loop counter R2 = 3
; Expected:  exactly three loop iterations (SUB sets Z on the third),
;            JMP taken forward, BCS taken after 1-1 (C=1) -> LEDs = 0xA5
        LDI  R1, 1
        LDI  R6, 0
        LDI  R2, 3
LOOP:   SUB  R2, R2, R1  ; runs 3x; third time sets Z=1, C=1
        BNE  LOOP        ; taken twice, falls through on the third
        BNE  BAD1        ; must NOT be taken now (Z=1)
        JMP  FWD         ; taken: skips the error block
BAD1:   ADD  R6, R6, R1
FWD:    BCS  F1          ; flags still from SUB 1-1: C=1 -> taken
        ADD  R6, R6, R1
F1:     LDI  R7, 0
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
