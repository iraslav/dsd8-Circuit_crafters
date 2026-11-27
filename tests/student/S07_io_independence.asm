; S07 — I/O spaces are independent; IN/OUT leave flags unchanged
; ID:        S07
; Purpose:   T31/T32/T35 flavour: OUT then IN from switches; unmapped-port
;            read returns 0x00 and its write is harmless; IN after CMP must
;            not disturb the flags a following branch tests.
; Input:     switches = 0x00 (harness default); buttons = 0x00
; Expected:  LEDs = 0xA5
        LDI  R1, 1
        LDI  R6, 0
        LDI  R2, 0xC3
        OUT  0x02, R2    ; LEDs = 0xC3 (later overwritten by the marker)
        IN   R3, 0x00    ; switches (independent space)
        LDI  R4, 0x00
        CMP  R3, R4
        BEQ  I1OK
        ADD  R6, R6, R1
I1OK:   LDI  R2, 0x99
        OUT  0x33, R2    ; unmapped peripheral port: write discarded (T32)
        IN   R4, 0x33    ; unmapped read returns 0x00 (T32)
        LDI  R2, 0x00
        CMP  R4, R2
        BEQ  I2OK
        ADD  R6, R6, R1
I2OK:   LDI  R2, 0x7F
        LDI  R3, 0x7F
        CMP  R2, R3      ; Z=1, C=1
        IN   R5, 0x01    ; buttons: IN must leave flags untouched (T35)
        BEQ  I3OK        ; tests the OLD Z flag: must still be taken
        ADD  R6, R6, R1
I3OK:   LDI  R7, 0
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
