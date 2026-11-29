; D07 — Number Comparison (find the larger value)
; Category: Control Flow · Difficulty: Easy
; Purpose: compare two unsigned numbers with CMP and keep the larger one,
;          using BCS (C=1 means no borrow, i.e. first operand >= second).
; Expected: LEDs = 0x37 (the larger of 0x37 and 0x12).
        LDI  R1, 0x37
        LDI  R2, 0x12
        CMP  R1, R2     ; 0x37 - 0x12: C=1 (no borrow) -> R1 >= R2
        BCS  R1BIG      ; keep R1
        MOV  R1, R2     ; R2 was larger -> use it
R1BIG:  OUT  0x02, R1   ; LEDs = 0x37
        HLT
