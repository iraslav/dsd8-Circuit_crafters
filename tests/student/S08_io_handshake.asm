; S08 — SLOW_ECHO handshake, repeated accesses (T34 flavour)
; ID:        S08
; Purpose:   the io_ready handshake: OUT then IN to port 0x40 twice with
;            different bytes; the CPU must wait while io_ready is low and
;            must not lose or duplicate a transfer. The golden simulator is
;            functional for I/O, so the golden trace cannot see the stall —
;            but the retired results must match it exactly.
; Input:     bytes 0xA7 and 0x3C written to SLOW_ECHO (port 0x40)
; Expected:  both read-backs return the written byte -> LEDs = 0xA5
        LDI  R1, 1
        LDI  R6, 0
        LDI  R2, 0xA7
        OUT  0x40, R2    ; stall 0-7 cycles in RTL, never in golden
        IN   R3, 0x40    ; stall again; returns the stored byte
        CMP  R3, R2
        BEQ  E1OK
        ADD  R6, R6, R1
E1OK:   LDI  R2, 0x3C
        OUT  0x40, R2
        IN   R3, 0x40
        CMP  R3, R2
        BEQ  E2OK
        ADD  R6, R6, R1
E2OK:   LDI  R7, 0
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
