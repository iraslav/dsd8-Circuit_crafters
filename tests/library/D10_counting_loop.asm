; D10 — Counting Loop
; Category: Control Flow · Difficulty: Easy
; Purpose: count from 0 up to 10 in a compare-driven loop and show the final
;          count on the LEDs.
; Expected: LEDs = 0x0A (10); loop executes 11 times (counts 0 through 10).
        LDI  R1, 0      ; counter
        LDI  R2, 10     ; target
        LDI  R3, 1      ; increment
LOOP:   ADD  R1, R1, R3 ; counter += 1
        CMP  R1, R2
        BNE  LOOP       ; repeat until counter == 10
        OUT  0x02, R1   ; LEDs = 10 = 0x0A
        HLT
