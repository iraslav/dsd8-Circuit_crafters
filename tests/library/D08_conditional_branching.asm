; D08 — Conditional Branching (both outcomes)
; Category: Control Flow · Difficulty: Medium
; Purpose: run the same comparison twice — first equal (BEQ taken, LED 0x11),
;          then different (BEQ not taken, LED 0x22) — proving both branch
;          outcomes execute the correct path.
; Expected: LEDs end at 0x22, passing through 0x11 along the way.
        LDI  R1, 7
        LDI  R2, 7
        CMP  R1, R2     ; equal -> Z=1
        BEQ  EQ1        ; taken
        LDI  R3, 0xFF   ; skipped
EQ1:    LDI  R4, 0x11
        OUT  0x02, R4   ; LEDs = 0x11 (equal path)
        LDI  R1, 8
        CMP  R1, R2     ; 8 vs 7 -> not equal
        BEQ  EQ2        ; NOT taken this time
        LDI  R4, 0x22
        OUT  0x02, R4   ; LEDs = 0x22 (different path)
EQ2:    HLT
