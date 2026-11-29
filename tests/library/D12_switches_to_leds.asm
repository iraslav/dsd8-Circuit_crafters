; D12 — Switches to LEDs (input and output)
; Category: Memory & I/O · Difficulty: Easy
; Purpose: read the eight slide switches (port 0x00) and copy the value to
;          the LEDs (port 0x02) — the classic input/output mirror.
; Expected: LEDs mirror the switch value; in simulation all switches are off,
;           so LEDs = 0x00.
        IN   R1, 0x00   ; read the slide switches
        OUT  0x02, R1   ; LEDs = switches
        HLT
