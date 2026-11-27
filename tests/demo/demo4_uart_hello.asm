; demo4_uart_hello.asm -- Appendix B.4 flavour, halting variant
; Sends "Hi!" through UART_TX (port 0x20) and halts. The full B.4 polling
; echo cannot be reproduced against the supplied reference peripherals
; (UART_RX never has a byte waiting -- documented in sim/peripherals.v),
; so this demo shows the transmit path on the terminal instead, and the
; io_ready handshake is demonstrated separately through SLOW_ECHO.

        LDI  R1, 0x48   ; 'H'
        OUT  0x20, R1
        LDI  R1, 0x69   ; 'i'
        OUT  0x20, R1
        LDI  R1, 0x21   ; '!'
        OUT  0x20, R1
        HLT
