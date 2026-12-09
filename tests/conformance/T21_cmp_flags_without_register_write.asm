; CMP changes flags but reports no register write.
        LDI R0, 0x11
        LDI R1, 0x22
        CMP R0, R1
        MOV R2, R0
        HLT
