; Find unsigned max/min across eight DMEM bytes.
        LDI R0, 0
        LDI R1, 0x22
        ST [R0], R1
        LDI R0, 1
        LDI R1, 0xF0
        ST [R0], R1
        LDI R0, 2
        LDI R1, 0x04
        ST [R0], R1
        LDI R0, 3
        LDI R1, 0x80
        ST [R0], R1
        LDI R0, 4
        LDI R1, 0x13
        ST [R0], R1
        LDI R0, 5
        LDI R1, 0xFF
        ST [R0], R1
        LDI R0, 6
        LDI R1, 0x01
        ST [R0], R1
        LDI R0, 7
        LDI R1, 0x44
        ST [R0], R1
        LDI R0, 0
        LD R2, [R0]
        LD R3, [R0]
        LDI R0, 1
        LDI R1, 7
        LDI R7, 1
LOOP:   LD R4, [R0]
        CMP R4, R2
        BCC NEW_MAX
MAX_DONE: CMP R4, R3
        BCS MIN_DONE
        MOV R3, R4
MIN_DONE: ADD R0, R0, R7
        SUB R1, R1, R7
        BNE LOOP
        HLT
NEW_MAX: MOV R2, R4
        JMP MAX_DONE
