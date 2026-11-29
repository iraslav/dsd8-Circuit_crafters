; D11 — Population Count (count the set bits)
; Category: Logic & Shifts · Difficulty: Medium
; Purpose: shift 0xB7 right eight times; each shifted-out bit lands in the
;          carry flag and is added to the count (the Appendix B.2 idiom).
; Expected: LEDs = 0x06 (0xB7 = 1011 0111 has six set bits).
        LDI  R1, 0xB7   ; 1011 0111 -- six bits set
        LDI  R2, 0      ; bit count
        LDI  R3, 8      ; bits remaining
        LDI  R4, 1      ; the constant 1
LOOP:   SHR  R1, R1     ; old bit 0 lands in C
        BCC  SKIP       ; bit was clear -> skip the add
        ADD  R2, R2, R4
SKIP:   SUB  R3, R3, R4
        BNE  LOOP       ; SUB set Z when the counter hit zero
        OUT  0x02, R2   ; LEDs = 6 = 0x06
        HLT
