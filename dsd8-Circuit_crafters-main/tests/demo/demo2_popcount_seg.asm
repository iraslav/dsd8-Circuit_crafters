; demo2_popcount_seg.asm -- Appendix B.2 (population count) + 7-segment
; Counts the set bits of 0xB7 (six), shows the count on the LEDs AND on
; the seven-segment display (digit 0 enabled, value 6).

        LDI  R1, 0xB7   ; 1011 0111 -- six bits set
        LDI  R2, 0      ; count
        LDI  R3, 8      ; bits remaining
        LDI  R4, 1
LOOP:   SHR  R1, R1     ; the old bit 0 lands in C
        BCC  SKIP       ; C=0, so that bit was clear
        ADD  R2, R2, R4
SKIP:   SUB  R3, R3, R4
        BNE  LOOP       ; SUB set Z when the counter hit zero
        OUT  0x02, R2   ; LEDs  <- 6
        OUT  0x10, R2   ; SEG_VALUE <- 6
        LDI  R4, 1
        OUT  0x11, R4   ; SEG_ENABLE <- digit 0
        HLT
