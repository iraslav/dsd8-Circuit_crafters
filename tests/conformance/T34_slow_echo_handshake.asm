; Repeated SLOW_ECHO transfers must not be lost or duplicated.
        LDI R0, 0x11
        OUT 0x40, R0
        IN R1, 0x40
        LDI R0, 0xA5
        OUT 0x40, R0
        IN R2, 0x40
        LDI R0, 0x5A
        OUT 0x40, R0
        IN R3, 0x40
        HLT
