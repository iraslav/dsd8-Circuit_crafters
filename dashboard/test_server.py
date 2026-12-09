import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from server import app, write_gtkwave_savefile


class DashboardApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_health_and_examples_are_available(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json["status"], "online")

        examples = self.client.get("/api/examples")
        self.assertEqual(examples.status_code, 200)
        items = examples.json["examples"]
        self.assertEqual(len(items), 25)
        spi_examples = {item["id"]: item for item in items if item["id"].startswith("spi-")}
        self.assertEqual(
            list(spi_examples),
            [
                "spi-integration",
                "spi-slow-clock",
                "spi-two-transfers",
                "spi-reply-check",
                "spi-three-byte",
                "spi-clock-change",
            ],
        )
        self.assertEqual(
            [spi_examples[key]["category"] for key in spi_examples],
            ["Easy", "Medium", "Hard", "Hard", "Hard", "Hard"],
        )
        self.assertEqual(
            [spi_examples[key]["label"] for key in spi_examples],
            [
                "SPI One-byte exchange",
                "SPI Slower clock",
                "SPI Two transfers",
                "SPI Reply validation",
                "SPI Three-byte sequence",
                "SPI Clock change between transfers",
            ],
        )
        self.assertEqual(
            {item["category"] for item in items},
            {"Easy", "Medium", "Hard"},
        )
        self.assertEqual(
            [item["label"] for item in items if item["category"] == "Easy"][:5],
            ["Addition", "Subtraction", "AND operation", "OR operation", "Memory store/load"],
        )

    def test_assembler_reports_invalid_source(self):
        response = self.client.post("/api/assemble", json={"source": "NOT_AN_OPCODE"})
        self.assertEqual(response.status_code, 422)
        self.assertIn("Assembler rejected", response.json["error"])

    def test_spi_run_returns_rtl_trace_memory_and_vcd_signals(self):
        examples = self.client.get("/api/examples").json["examples"]
        source = next(item["source"] for item in examples if item["id"] == "spi-integration")
        response = self.client.post(
            "/api/run",
            json={
                "source": source,
                "spi_rx": 0x3C,
                "switches": 0,
                "buttons": 0,
                "max_cycles": 500,
            },
        )
        self.assertEqual(response.status_code, 200, response.json)
        run_id = response.json["run_id"]
        self.assertTrue(response.json["summary"]["halted"])
        self.assertEqual(len(response.json["spi_frames"]), 1)
        frame = response.json["spi_frames"][0]
        self.assertTrue(frame["complete"])
        self.assertEqual((frame["tx_write"], frame["tx"], frame["rx"]), (0xA6, 0xA6, 0x3C))
        self.assertEqual(frame["readback"]["byte"], 0x3C)

        trace_response = self.client.get(f"/api/runs/{run_id}/trace")
        self.assertEqual(trace_response.status_code, 200)
        trace = trace_response.json["trace"]
        self.assertTrue(any(row["retire"] == 1 for row in trace))
        self.assertEqual(trace[-1]["registers"][1], 0x3C)

        memory_response = self.client.get(f"/api/runs/{run_id}/memory")
        self.assertEqual(memory_response.status_code, 200)
        self.assertEqual(len(memory_response.json["memory"]["data"]), 256)
        self.assertEqual(memory_response.json["memory"]["instructions"][0]["value"], 0x10A6)

        waveform_response = self.client.get(
            f"/api/runs/{run_id}/waveform?signals="
            "Clock,PC,FSM_state,ALU_A,ALU_B,ALU_result,ALU_flags,Flags,"
            "Memory_read_data,IO_ready,IO_read_data,MOSI,MISO,SCLK,CS_n"
        )
        self.assertEqual(waveform_response.status_code, 200)
        signals = {signal["name"]: signal for signal in waveform_response.json["signals"]}
        self.assertTrue(all(signal["available"] for signal in signals.values()))
        self.assertEqual(waveform_response.json["timescale"], "1ps")
        self.assertGreater(len(signals["SCLK"]["transitions"]), 0)

    def test_spi_progression_uses_slave_reply_divider_and_two_frames(self):
        examples = {
            item["id"]: item["source"]
            for item in self.client.get("/api/examples").json["examples"]
            if item["id"].startswith("spi-")
        }
        expected_registers = {
            "spi-integration": {1: 0x5A},
            "spi-slow-clock": {1: 0x5A},
            "spi-two-transfers": {1: 0x5A, 2: 0x5A},
            "spi-reply-check": {1: 0x5A, 2: 0xEE},
            "spi-three-byte": {1: 0x5A, 2: 0x5A, 3: 0x5A},
            "spi-clock-change": {1: 0x5A, 2: 0x5A},
        }
        expected_frames = {
            "spi-integration": 1,
            "spi-slow-clock": 1,
            "spi-two-transfers": 2,
            "spi-reply-check": 1,
            "spi-three-byte": 3,
            "spi-clock-change": 2,
        }
        expected_tx_bytes = {
            "spi-integration": [0xA6],
            "spi-slow-clock": [0xA6],
            "spi-two-transfers": [0xA6, 0x5A],
            "spi-reply-check": [0xA6],
            "spi-three-byte": [0xA6, 0x5A, 0xC3],
            "spi-clock-change": [0xA6, 0x5A],
        }
        for example_id, registers in expected_registers.items():
            with self.subTest(example=example_id):
                response = self.client.post(
                    "/api/run",
                    json={
                        "source": examples[example_id],
                        "spi_rx": 0x5A,
                        "max_cycles": 1000,
                    },
                )
                self.assertEqual(response.status_code, 200, response.json)
                self.assertTrue(response.json["summary"]["halted"])
                decoded = response.json["spi_frames"]
                self.assertEqual(len(decoded), expected_frames[example_id])
                self.assertEqual([frame["tx"] for frame in decoded], expected_tx_bytes[example_id])
                self.assertEqual([frame["readback"]["byte"] for frame in decoded], [0x5A] * len(decoded))
                expected_dividers = {
                    "spi-slow-clock": [3], "spi-clock-change": [0, 3],
                }.get(example_id, [0] * len(decoded))
                self.assertEqual([frame["divider"] for frame in decoded], expected_dividers)
                for frame in decoded:
                    self.assertTrue(frame["complete"])
                    self.assertEqual(frame["falling_edges"], 8)
                    self.assertEqual(frame["end_cycle"] - frame["start_cycle"], 16 * (frame["divider"] + 1))
                    self.assertGreater(frame["readback"]["cycle"], frame["end_cycle"])
                for register, value in registers.items():
                    self.assertEqual(response.json["summary"]["registers"][register], value)

                trace = self.client.get(
                    f"/api/runs/{response.json['run_id']}/trace"
                ).json["trace"]
                frames = sum(
                    row["spi_cs_n"] == 0
                    and (index == 0 or trace[index - 1]["spi_cs_n"] != 0)
                    for index, row in enumerate(trace)
                )
                self.assertEqual(frames, expected_frames[example_id])

                sampled_frames = []
                active_frame = None
                previous = None
                for row in trace:
                    if row["spi_cs_n"] == 0 and (
                        previous is None or previous["spi_cs_n"] != 0
                    ):
                        active_frame = {"tx": [], "rx": []}
                        sampled_frames.append(active_frame)
                    if (
                        active_frame is not None
                        and row["spi_cs_n"] == 0
                        and row["spi_sclk"] == 1
                        and (
                            previous is None
                            or previous["spi_sclk"] != 1
                            or previous["spi_cs_n"] != 0
                        )
                    ):
                        active_frame["tx"].append(row["spi_mosi"])
                        active_frame["rx"].append(row["spi_miso"])
                    if (
                        active_frame is not None
                        and row["spi_cs_n"] == 1
                        and previous is not None
                        and previous["spi_cs_n"] == 0
                    ):
                        active_frame = None
                    previous = row

                def to_byte(bits):
                    self.assertEqual(len(bits), 8)
                    return sum(bit << (7 - index) for index, bit in enumerate(bits))

                self.assertEqual(
                    [to_byte(frame["tx"]) for frame in sampled_frames],
                    expected_tx_bytes[example_id],
                )
                self.assertEqual(
                    [to_byte(frame["rx"]) for frame in sampled_frames],
                    [0x5A] * expected_frames[example_id],
                )

                waveform = self.client.get(
                    f"/api/runs/{response.json['run_id']}/waveform"
                    "?signals=MOSI,MISO,SCLK,CS_n"
                ).json["signals"]
                signals = {signal["name"]: signal for signal in waveform}
                self.assertTrue(
                    all(signals[name]["available"] for name in ("MOSI", "MISO", "SCLK", "CS_n"))
                )
                self.assertTrue(
                    all(signals[name]["transitions"] for name in ("MOSI", "MISO", "SCLK", "CS_n"))
                )

                if example_id == "spi-slow-clock":
                    self.assertTrue(
                        any(
                            row["io_wr"] == 1
                            and row["io_ready"] == 1
                            and row["io_port"] == 0x50
                            and row["io_wdata"] == 3
                            for row in trace
                        )
                    )
                if example_id == "spi-clock-change":
                    divider_values = [
                        row["io_wdata"]
                        for row in trace
                        if row["io_wr"] == 1
                        and row["io_ready"] == 1
                        and row["io_port"] == 0x50
                    ]
                    self.assertEqual(divider_values, [0, 3])

    def test_back_to_back_tx_waits_for_busy_but_never_deadlocks_on_unread_rx(self):
        response = self.client.post("/api/run", json={
            "source": (
                "LDI R0, 0xA6\nLDI R1, 0x5A\n"
                "OUT 0x52, R0\nOUT 0x52, R1\n"
                "LDI R2, 2\nWAIT: IN R3, 0x51\nAND R3, R3, R2\nBEQ WAIT\n"
                "IN R4, 0x53\nHLT\n"
            ),
            "spi_rx": 0x96,
            "max_cycles": 100,
        })
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json["summary"]["halted"])
        self.assertEqual(response.json["summary"]["registers"][4], 0x96)
        first, second = response.json["spi_frames"]
        self.assertEqual((first["tx"], second["tx"]), (0xA6, 0x5A))
        self.assertTrue(first["rx_discarded"])
        self.assertIsNone(first["readback"])
        self.assertGreater(second["wait_cycles"], 0)
        self.assertEqual(second["readback"]["byte"], 0x96)
        trace = self.client.get(f"/api/runs/{response.json['run_id']}/trace").json["trace"]
        writes = [row for row in trace if row["io_wr"] == 1 and row["io_port"] == 0x52]
        self.assertEqual([row["io_wdata"] for row in writes if row["retire"]], [0xA6, 0x5A])
        stalls = [row for row in writes if row["io_ready"] == 0]
        self.assertTrue(all(row["retire"] == 0 and row["pc"] == 3 and row["io_wdata"] == 0x5A for row in stalls))

    def test_halt_during_spi_reports_incomplete_frame_without_byte_readback(self):
        response = self.client.post("/api/run", json={
            "source": "LDI R0, 0x55\nOUT 0x52, R0\nHLT\n",
            "max_cycles": 100,
        })
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json["summary"]["halted"])
        frame, = response.json["spi_frames"]
        self.assertFalse(frame["complete"])
        self.assertIsNone(frame["end_cycle"])
        self.assertIsNone(frame["readback"])
        self.assertIsNone(frame["rx"])
        self.assertLess(len(frame["samples"]), 8)

    def test_spi_max_divider_completes_within_dashboard_budget(self):
        response = self.client.post("/api/run", json={
            "source": (
                "LDI R0, 255\nOUT 0x50, R0\nLDI R0, 0x81\nOUT 0x52, R0\n"
                "LDI R2, 2\nWAIT: IN R3, 0x51\nAND R3, R3, R2\nBEQ WAIT\n"
                "IN R4, 0x53\nHLT\n"
            ),
            "spi_rx": 0x81,
            "max_cycles": 5000,
        })
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json["summary"]["halted"])
        frame, = response.json["spi_frames"]
        self.assertTrue(frame["complete"])
        self.assertEqual(frame["end_cycle"] - frame["start_cycle"], 4096)
        self.assertEqual((frame["tx"], frame["rx"], frame["readback"]["byte"]), (0x81, 0x81, 0x81))

    def test_verification_suite_is_allowlisted(self):
        response = self.client.post("/api/verify", json={"suite": "arbitrary-command"})
        self.assertEqual(response.status_code, 400)

    def test_trace_captures_data_memory_load_values(self):
        response = self.client.post(
            "/api/run",
            json={
                "source": (
                    "LDI R0, 0x2A\n"
                    "LDI R1, 0x40\n"
                    "ST [R1], R0\n"
                    "LD R2, [R1]\n"
                    "HLT\n"
                ),
                "max_cycles": 100,
            },
        )
        self.assertEqual(response.status_code, 200, response.json)
        run_id = response.json["run_id"]
        trace_response = self.client.get(f"/api/runs/{run_id}/trace")
        self.assertEqual(trace_response.status_code, 200)

        load_row = next(
            row for row in trace_response.json["trace"]
            if row["retire"] == 1 and row["instruction"].startswith("LD R2")
        )
        self.assertEqual(load_row["dmem_addr"], 0x40)
        self.assertEqual(load_row["dmem_rdata"], 0x2A)

    def test_gtkwave_endpoint_launches_cached_vcd_and_reports_missing_install(self):
        response = self.client.post(
            "/api/run",
            json={"source": "LDI R0, 0x2A\nHLT\n", "max_cycles": 100},
        )
        self.assertEqual(response.status_code, 200, response.json)
        run_id = response.json["run_id"]

        with patch.dict("server.os.environ", {"GTKWAVE_EXECUTABLE": ""}), patch(
            "server.shutil.which", return_value=None
        ):
            unavailable = self.client.post(f"/api/runs/{run_id}/gtkwave")
        self.assertEqual(unavailable.status_code, 503)
        self.assertIn("GTKWave executable not found", unavailable.json["error"])

        with patch("server.shutil.which", return_value="gtkwave.exe"), patch(
            "server.subprocess.Popen"
        ) as popen:
            launched = self.client.post(f"/api/runs/{run_id}/gtkwave")
        self.assertEqual(launched.status_code, 200, launched.json)
        popen.assert_called_once()
        command = popen.call_args.args[0]
        self.assertEqual(command[0], "gtkwave.exe")
        self.assertTrue(command[1].endswith(f"{run_id}.vcd"))
        self.assertTrue(command[2].endswith(f"{run_id}.gtkw"))
        savefile = Path(command[2]).read_text(encoding="utf-8")
        self.assertIn("dashboard_tb.dut.clk", savefile)
        self.assertIn("dashboard_tb.dut.imem_addr[8:0]", savefile)
        self.assertIn("dashboard_tb.dut.cpu.alu_inst.a[7:0]", savefile)
        self.assertIn("*-14.324258 -1", savefile)

        with tempfile.TemporaryDirectory() as temp_dir:
            executable = Path(temp_dir) / "gtkwave.exe"
            executable.write_text("", encoding="utf-8")
            with patch.dict(
                "server.os.environ", {"GTKWAVE_EXECUTABLE": str(executable)}
            ), patch("server.shutil.which", return_value=None), patch(
                "server.subprocess.Popen"
            ) as popen:
                configured = self.client.post(f"/api/runs/{run_id}/gtkwave")
            self.assertEqual(configured.status_code, 200, configured.json)
            self.assertEqual(popen.call_args.args[0][0], str(executable))

    def test_gtkwave_savefile_zoom_scales_with_vcd_duration(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            save_path = write_gtkwave_savefile(
                Path(temp_dir) / "trace.vcd",
                {"end_time": 112_000, "signals": []},
            )
            savefile = save_path.read_text(encoding="utf-8")
        self.assertIn("*-14.961688 -1", savefile)

    def test_every_example_runs_on_rtl_and_matches_its_demo_result(self):
        examples = self.client.get("/api/examples").json["examples"]
        expected_registers = {
            "add-subtract": {2: 0x0C, 3: 0x07},
            "branch-equal": {2: 0x01},
            "addition": {2: 12},
            "subtraction": {2: 5},
            "and-operation": {2: 0x08},
            "or-operation": {2: 0x0D},
            "memory-store-load": {2: 42},
            "arithmetic-flags": {2: 0x80},
            "logical-operations": {3: 0x80},
            "shift-operations": {1: 0x02, 2: 0x40},
            "compare-branches": {7: 0},
            "counter-loop": {0: 0},
            "memory-roundtrip": {2: 0xA5, 3: 0x5A},
            "memory-boundaries": {4: 0x5A, 5: 0xA5},
            "board-io": {0: 0xA5, 1: 0x15},
            "slow-echo": {1: 0x11, 2: 0xA5, 3: 0x5A},
            "multiply-leds": {3: 91},
            "population-count": {2: 6},
            "spi-integration": {1: 0x3C},
            "spi-slow-clock": {1: 0x3C},
            "spi-two-transfers": {1: 0x3C, 2: 0x3C},
            "spi-reply-check": {1: 0x3C, 2: 0xA5},
            "spi-three-byte": {1: 0x3C, 2: 0x3C, 3: 0x3C},
            "spi-clock-change": {1: 0x3C, 2: 0x3C},
            "spi-reply-check": {1: 0x3C, 2: 0xA5},
            "spi-three-byte": {1: 0x3C, 2: 0x3C, 3: 0x3C},
            "spi-clock-change": {1: 0x3C, 2: 0x3C},
        }
        expected_leds = {
            "add-subtract": 0x07,
            "branch-equal": 0x01,
            "addition": 12,
            "subtraction": 5,
            "and-operation": 0x08,
            "or-operation": 0x0D,
            "memory-store-load": 42,
            "board-io": 0xA5,
            "multiply-leds": 91,
            "population-count": 6,
            "spi-slow-clock": 0x3C,
            "spi-two-transfers": 0x3C,
            "spi-reply-check": 0xA5,
            "spi-three-byte": 0x3C,
            "spi-clock-change": 0x3C,
            "spi-reply-check": 0xA5,
            "spi-three-byte": 0x3C,
            "spi-clock-change": 0x3C,
        }

        for example in examples:
            with self.subTest(example=example["id"]):
                response = self.client.post(
                    "/api/run",
                    json={
                        "source": example["source"],
                        "spi_rx": 0x3C,
                        "switches": 0xA5,
                        "buttons": 0x15,
                        "max_cycles": 2500,
                    },
                )
                self.assertEqual(response.status_code, 200, response.json)
                result = response.json
                summary = result["summary"]
                self.assertTrue(summary["halted"], example["label"])
                self.assertGreater(summary["instructions_retired"], 0)
                for register, value in expected_registers.get(example["id"], {}).items():
                    self.assertEqual(summary["registers"][register], value)
                if example["id"] in expected_leds:
                    self.assertEqual(summary["leds"], expected_leds[example["id"]])
                if example["id"] == "bubble-sort":
                    memory = self.client.get(f"/api/runs/{result['run_id']}/memory").json["memory"]["data"]
                    self.assertEqual(
                        [item["value"] for item in memory[:8]],
                        [1, 2, 3, 4, 6, 7, 8, 9],
                    )


if __name__ == "__main__":
    unittest.main()
