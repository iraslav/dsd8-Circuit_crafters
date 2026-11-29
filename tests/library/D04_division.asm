; D04 — Division Using Repeated Subtraction
; Category: Arithmetic · Difficulty: Medium
; Purpose: the DSD-8 has no divide instruction, so 48 / 8 is computed by
;          subtracting the divisor until the dividend drops below it,
;          counting the subtractions (quotient). C=1 after SUB means
;          "no borrow" = dividend was still >= divisor.
; Expected: LEDs = 0x06 (quotient 6, remainder 0).
        LDI  R1, 48     ; dividend
        LDI  R2, 8      ; divisor
        LDI  R3, 0      ; quotient
        LDI  R4, 1      ; the constant 1
LOOP:   SUB  R5, R1, R2 ; R5 = dividend - divisor
        BCC  DONE       ; borrow occurred -> dividend < divisor -> done
        MOV  R1, R5     ; dividend = R5 (assembles to OR R1,R5,R5)
        ADD  R3, R3, R4 ; quotient += 1
        JMP  LOOP
DONE:   OUT  0x02, R3   ; LEDs = 6 = 0x06
        HLT
