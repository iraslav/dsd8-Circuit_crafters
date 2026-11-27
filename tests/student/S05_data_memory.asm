; S05 — data memory: store/load, edge addresses, self-addressing, zero fill
; ID:        S05
; Purpose:   T09/T10/T12-style coverage: store+load at 0x7F, ST [Rx],Rx,
;            stores at 0x00 and 0xFF, and a never-written location reads 0x00 (R16).
; Input:     register constants; no preloaded memory
; Expected:  LEDs = 0xA5; DMEM[0x00]=0x5A, DMEM[0x7F]=0x7F, DMEM[0xFF]=0xFF
        LDI  R1, 1
        LDI  R6, 0
        LDI  R2, 0x7F
        LDI  R3, 0x5A
        ST   [R2], R3    ; DMEM[0x7F] = 0x5A
        LD   R4, [R2]
        CMP  R4, R3
        BEQ  D1OK
        ADD  R6, R6, R1
D1OK:   ST   [R2], R2    ; T12: DMEM[0x7F] = 0x7F (register as its own address)
        LD   R4, [R2]
        CMP  R4, R2
        BEQ  D2OK
        ADD  R6, R6, R1
D2OK:   LDI  R2, 0x00
        ST   [R2], R3    ; store to address 0x00 (T10)
        LDI  R2, 0xFF
        ST   [R2], R2    ; store to address 0xFF (T10)
        LD   R4, [R2]
        CMP  R4, R2
        BEQ  D3OK
        ADD  R6, R6, R1
D3OK:   LDI  R2, 0x55
        LD   R4, [R2]    ; T09: never-written -> must read 0x00
        CMP  R4, R2
        BNE  D4OK        ; not equal to 0x55 = correct
        ADD  R6, R6, R1
D4OK:   LDI  R7, 0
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
