# DSD-8 SPI extension

The project SPI master is a simulation-verified add-on in the separate I/O
port space; it does not change
the baseline `dsd8_top` board interface. Use `dsd8_spi_top` to expose
`spi_sclk`, `spi_mosi`, `spi_miso`, and active-low `spi_cs_n`.

## Register map

| Port | Access | Meaning |
| --- | --- | --- |
| `0x50` | read/write | Clock divider. Reset value is zero. |
| `0x51` | read | Status: bit 0 is busy; bit 1 is RX data valid; bits 7:2 are zero. |
| `0x52` | write | Start one 8-bit transmit/receive transaction. |
| `0x53` | read | Received byte; reading clears RX-valid. Reads with no valid byte return zero. |

SPI uses Mode 0 (SCLK idle low, sample MISO on rising edges), sends the most
significant bit first, and asserts CS for one byte. Each SCLK half-period lasts
`divider + 1` processor clock cycles, so
`SCLK = processor_clock / (2 * (divider + 1))`.

The master has one receive-byte buffer and no FIFO. A TX or divider write stalls
only while a frame is active, for at most the duration of the current frame
(`16 * (divider + 1)` CPU clocks, at most 4096). Once idle, a new TX clears
RX-valid and discards any unread reply. Poll status bit 1 and read `0x53` before
starting another frame if you need to preserve the reply. Reading `0x53` while
RX-valid is clear immediately returns zero. Keeping unread RX as a wait condition
would deadlock a single CPU blocked in `OUT`: it could never reach the `IN`
needed to clear the condition.

## Software sequence

1. Optionally write a divider value to `0x50` while idle.
2. Write a byte to `0x52` to start the full-duplex transfer.
3. Poll `0x51` until bit 1 is set.
4. Read `0x53` to get the received byte and clear RX-valid.
5. Repeat from step 2.

## Dashboard examples

The Workbench includes six SPI programs:

1. **One-byte exchange:** sends `0xA6`, waits for RX-valid, and reads one reply.
2. **Slower clock:** sets divider `3`, making each SCLK half-period four processor clocks.
3. **Two transfers:** sends `0xA6` and `0x5A`, reading each reply before the next transfer.
4. **Reply validation:** compares the received byte with `0x3C` and writes a pass/fail marker to the LEDs.
5. **Three-byte sequence:** sends `0xA6`, `0x5A`, and `0xC3`, reading each reply before continuing.
6. **Clock change between transfers:** sends two frames at divider values `0` and `3`.

Choose **SPI One-byte exchange** in the assembly workbench, then click
**Run RTL**. The SPI section shows the latest frame, including its pin samples,
divider and CPU readback. All frames appear in the SPI waveform preset.
Change **Simulated slave reply** before running **SPI Reply validation** to
show the result in the cycle trace: the write to LED port `0x02` is `0xA5`
with `0x3C` and `0xEE` with `0x5A`.
For the separate CPU integration demo, run **Multiplication** (local T36)
and **Population count** (local T37) from the workbench. The RTL LED values
are `0x5B` and `0x06`, respectively.

`tb/tb_spi_master.v` checks divider timing, Mode 0 edge behavior, bit order,
status, bounded backpressure, receive data, RX clearing, and reset during a
frame. `tb/tb_spi_top.v` exercises
the memory-mapped path from a processor program through the SPI wrapper and a
simulated slave. `dashboard/test_server.py` checks captured frames, CPU stalls
on consecutive TX writes, divider 255, and a partial frame when the capture
stops on HLT.
No physical FPGA validation is implied.
