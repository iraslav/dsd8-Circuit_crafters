; S09 — HLT stops retirement; nothing after HLT executes (R8/R9)
; ID:        S09
; Purpose:   instructions after HLT must never retire or change state:
;            the trailing LDI/OUT would overwrite the pass marker if the
;            processor kept running.
; Input:     marker 0xA5 written to LEDs before HLT
; Expected:  LEDs = 0xA5 (NOT 0xEE), exactly 3 instructions retired
        LDI  R5, 0xA5
        OUT  0x02, R5    ; LEDs = 0xA5
        HLT              ; execution must stop here
        LDI  R2, 0xEE    ; must never execute
        OUT  0x02, R2    ; would overwrite the marker if it did
        HLT
