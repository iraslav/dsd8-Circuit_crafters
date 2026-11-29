; demo3_bubble_sort.asm -- Appendix B.3 (bubble sort) + board output
; Sorts DMEM[0x00..0x07] = 5 3 9 1 7 2 8 4 into ascending order, then
; makes the result visible: LEDs = smallest byte, 7-seg = largest byte,
; UART TX sends the sorted array as ASCII ("12345789").
;
; The data is written into data memory by the program itself (a preamble
; of LDI/ST pairs), so no preloaded memory image is needed -- B.3's
; documented input and output are preserved exactly.

        LDI  R7, 1      ; the constant 1
        LDI  R3, 0      ; pointer to DMEM
        LDI  R5, 5
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 3
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 9
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 1
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 7
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 2
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 8
        ST   [R3], R5
        ADD  R3, R3, R7
        LDI  R5, 4
        ST   [R3], R5

        LDI  R1, 8      ; n                       (B.3 sort from the spec)
OUTER:  LDI  R2, 0      ; i = 0
        LDI  R6, 0      ; "a swap happened" flag
INNER:  MOV  R3, R2     ; assembles to OR R3, R2, R2
        ADD  R4, R3, R7 ; R4 = i + 1
        CMP  R4, R1
        BCS  ENDIN      ; i+1 >= n, so this pass is finished
        LD   R5, [R3]   ; a[i]
        LD   R0, [R4]   ; a[i+1]
        CMP  R5, R0
        BCC  NOSWAP     ; a[i] < a[i+1], already in order
        BEQ  NOSWAP     ; equal, nothing to do
        ST   [R3], R0   ; swap them
        ST   [R4], R5
        LDI  R6, 1
NOSWAP: ADD  R2, R2, R7
        JMP  INNER
ENDIN:  LDI  R0, 0
        CMP  R6, R0
        BNE  OUTER      ; repeat while any swap occurred

        LDI  R3, 0
        LD   R4, [R3]
        OUT  0x02, R4   ; LEDs    <- smallest byte
        LDI  R3, 7
        LD   R4, [R3]
        OUT  0x10, R4   ; SEG_VALUE <- largest byte
        LDI  R4, 1
        OUT  0x11, R4   ; SEG_ENABLE <- digit 0
        LDI  R3, 0      ; send the whole sorted array to the terminal
SENDL:  LD   R4, [R3]
        OUT  0x20, R4   ; UART_TX <- sorted bytes
        ADD  R3, R3, R7
        LDI  R5, 8
        CMP  R3, R5
        BNE  SENDL
        HLT
