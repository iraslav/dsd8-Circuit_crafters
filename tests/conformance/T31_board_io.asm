; Runner drives switches=A5 and buttons=15 for this test.
        IN R0, 0x00
        IN R1, 0x01
        OUT 0x02, R0
        OUT 0x10, R0
        OUT 0x11, R1
        HLT
