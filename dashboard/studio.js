"use strict";

const WAVE_PRESETS = {
  cpu: [
    "Clock", "Reset_n", "PC", "Instruction", "FSM_state", "Retire", "Halted",
    "ALU_A", "ALU_B", "ALU_result", "ALU_flags", "Flags",
    "Register_write_enable", "Register_write_address", "Register_write_data"
  ],
  memory: [
    "Clock", "PC", "Instruction", "Retire", "Memory_write_enable",
    "Memory_address", "Memory_read_data", "Memory_write_data"
  ],
  io: [
    "Clock", "FSM_state", "Retire", "IO_read", "IO_write", "IO_ready",
    "IO_port", "IO_read_data", "IO_write_data"
  ],
  spi: [
    "Clock", "MOSI", "MISO", "SCLK", "CS_n"
  ]
};

const state = {
  examples: [],
  trace: [],
  waveform: null,
  runId: null,
  running: false,
  spiFrames: [],
  frame: 0,
  retiredPrefix: [],
  lastRetirementAt: [],
  playback: null,
  waveZoom: 1,
  waveOffset: 0,
  waveCursor: null,
  selectedWaves: new Set(WAVE_PRESETS.cpu),
  selectedWavePreset: "cpu",
  lastRegisters: null,
  toastTimer: null
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const HEX = value => value == null ? "—" : `0x${Number(value).toString(16).toUpperCase().padStart(2, "0")}`;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function setTraceControlsEnabled(enabled) {
  for (const selector of ["#playButton", "#pauseButton", "#stepButton", "#resetButton", "#cycleSlider"]) {
    $(selector).disabled = !enabled;
  }
}

function renderExecutionPlaceholders() {
  const registerGrid = $("#registerGrid");
  registerGrid.replaceChildren();
  for (let index = 0; index < 8; index += 1) {
    const cell = node("div", "register-cell");
    cell.append(node("span", "", `R${index}`), node("strong", "", "—"));
    registerGrid.append(cell);
  }

  const flagsGrid = $("#flagsGrid");
  flagsGrid.replaceChildren();
  for (const key of ["Z", "N", "C", "V"]) {
    flagsGrid.append(node("span", "flag-cell", `${key} —`));
  }
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Server returned HTTP ${response.status} without JSON.`);
  }
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed with HTTP ${response.status}.`);
    error.log = payload.log || "";
    throw error;
  }
  return payload;
}

function showToast(message, kind = "") {
  const toast = $("#toast");
  toast.textContent = message;
  toast.className = `toast show ${kind}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.className = "toast"; }, 3200);
}

function setFeedback(message, kind = "") {
  const feedback = $("#runFeedback");
  feedback.textContent = message;
  feedback.className = `feedback ${kind}`;
}

function setBusy(buttons, busy, label) {
  for (const button of buttons) {
    button.disabled = busy;
    if (busy) button.dataset.originalText = button.textContent;
    else if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
  if (label) $("#runFeedback").textContent = label;
}

async function loadHealth() {
  const server = $(".server-state");
  const status = $("#serverStatus");
  try {
    const data = await api("/api/health");
    const ready = data.tools.iverilog && data.tools.vvp;
    server.classList.toggle("online", ready);
    server.classList.toggle("offline", !ready);
    status.textContent = ready ? "RTL READY" : "TOOLS MISSING";
    if (!ready) showToast("Icarus Verilog is required for RTL execution.", "error");
  } catch (error) {
    server.classList.add("offline");
    status.textContent = "SERVER OFFLINE";
  }
}

async function loadExamples() {
  const data = await api("/api/examples");
  state.examples = data.examples;
  const select = $("#exampleSelect");
  select.replaceChildren(...state.examples.map(example => {
    const option = node("option", "", example.label);
    option.value = example.id;
    return option;
  }));
  const preferred = state.examples[0];
  if (preferred && !$("#sourceEditor").value.trim()) loadExample(preferred);
}

function loadExample(example) {
  $("#exampleSelect").value = example.id;
  $("#sourceEditor").value = example.source;
  updateSourceCount();
  $("#workbenchState").textContent = "EXAMPLE LOADED";
  setFeedback("");
}

async function loadDocs() {
  const data = await api("/api/docs");
  const list = $("#docsList");
  list.replaceChildren();
  for (const documentInfo of data.documents) {
    const button = node("button", "doc-link", documentInfo.title);
    button.type = "button";
    button.addEventListener("click", () => openDoc(documentInfo.id));
    list.append(button);
  }
}

async function openDoc(id) {
  try {
    const data = await api(`/api/docs/${encodeURIComponent(id)}`);
    $("#docTitle").textContent = data.title;
    $("#docContent").textContent = data.content;
    $("#docViewer").hidden = false;
    $("#docViewer").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    showToast(error.message, "error");
  }
}

function updateSourceCount() {
  const editor = $("#sourceEditor");
  const source = editor.value;
  const lines = source ? source.split(/\r?\n/) : [];
  const count = lines.length;
  $("#sourceCount").textContent = `${count} LINE${count === 1 ? "" : "S"}`;
  $("#sourceLineNumbers").textContent = lines.map((_, index) => index + 1).join("\n");
  $("#sourceLineNumbers").scrollTop = editor.scrollTop;
  $("#workbenchState").textContent = "SOURCE EDITED";
  $("#workbenchState").className = "";
}

function parseByte(input) {
  const raw = input.trim();
  const value = /^(?:0x[0-9a-f]{1,2}|[0-9]{1,3})$/i.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(value) && value <= 0xFF ? value : null;
}

async function assembleSource() {
  if (state.running) return;
  state.running = true;
  const button = $("#assembleButton");
  setRunControls(true);
  button.classList.add("loading");
  $("#workbenchState").textContent = "ASSEMBLING";
  $("#workbenchState").className = "";
  setFeedback("");
  try {
    const data = await api("/api/assemble", {
      method: "POST",
      body: JSON.stringify({ source: $("#sourceEditor").value })
    });
    $("#workbenchState").textContent = `ASSEMBLED · ${data.count} WORDS`;
    $("#workbenchState").className = "success";
  } catch (error) {
    $("#workbenchState").textContent = "ASSEMBLY ERROR";
    $("#workbenchState").className = "error";
    setFeedback(error.log ? `${error.message}\n${error.log}` : error.message, "error");
  } finally {
    state.running = false;
    setRunControls(false);
    button.classList.remove("loading");
  }
}

function setRunControls(busy) {
  $("#runButton").disabled = $("#assembleButton").disabled = busy;
  $("#exampleSelect").disabled = busy;
  $("#sourceEditor").readOnly = $("#spiRxInput").readOnly = busy;
}

async function runProgram() {
  if (state.running) return;
  state.running = true;
  pauseTrace();
  setTraceControlsEnabled(false);
  const button = $("#runButton");
  const oldBadge = $("#runBadge").textContent;
  setRunControls(true);
  button.classList.add("loading");
  const originalLabel = button.textContent;
  button.textContent = "Running RTL…";
  $("#gtkWaveButton").disabled = true;
  $("#workbenchState").textContent = "RUNNING RTL";
  $("#workbenchState").className = "";
  $("#runBadge").textContent = "SIMULATION RUNNING";
  setFeedback("");
  try {
    const replyField = $("#spiRxInput");
    const spiRx = parseByte(replyField.value);
    replyField.setAttribute("aria-invalid", String(spiRx == null));
    if (spiRx == null) throw new Error("Simulated device reply: enter 0x00–0xFF (hex) or 0–255 (decimal).");
    const result = await api("/api/run", {
      method: "POST",
      body: JSON.stringify({
        source: $("#sourceEditor").value,
        spi_rx: spiRx,
        max_cycles: 5000
      })
    });
    const [trace, waveform] = await Promise.all([
      api(`/api/runs/${result.run_id}/trace`),
      api(`/api/runs/${result.run_id}/waveform`)
    ]);
    state.runId = result.run_id;
    state.trace = trace.trace;
    state.waveform = waveform;
    state.spiFrames = result.spi_frames;
    resetWaveView();
    $("#waveTimeScale").textContent = waveform.timescale || "TIMESCALE UNKNOWN";
    state.frame = 0;
    state.lastRegisters = null;
    state.retiredPrefix = [];
    state.lastRetirementAt = [];
    let retired = 0;
    let lastRetirement = null;
    for (const row of state.trace) {
      if (row.retire === 1) {
        retired += 1;
        lastRetirement = row;
      }
      state.retiredPrefix.push(retired);
      state.lastRetirementAt.push(lastRetirement);
    }
    $("#workbenchState").textContent = result.summary.halted ? "HALTED" : "CYCLE LIMIT REACHED";
    $("#workbenchState").className = result.summary.halted ? "success" : "warning";
    $("#cycleSlider").max = String(Math.max(0, state.trace.length - 1));
    $("#cycleSlider").value = "0";
    $("#timelineCount").textContent = `${state.trace.length} CYCLES`;
    renderTimeline(true);
    $("#runBadge").textContent = result.summary.halted ? "HALTED · RTL" : "CYCLE LIMIT · RTL";
    $("#runBadge").classList.toggle("halted", result.summary.halted);
    $("#runBadge").title = `Run ${result.run_id}`;
    setFrame(0);
    setTraceControlsEnabled(state.trace.length > 0);
    renderSpi();
    selectWavePreset(state.spiFrames.length ? "spi" : "cpu");
  } catch (error) {
    setTraceControlsEnabled(state.trace.length > 0);
    $("#runBadge").textContent = oldBadge;
    $("#workbenchState").textContent = "SIMULATION ERROR";
    $("#workbenchState").className = "error";
    setFeedback(error.log ? `${error.message}\n${error.log}` : error.message, "error");
    showToast(error.message, "error");
  } finally {
    state.running = false;
    setRunControls(false);
    button.classList.remove("loading");
    button.textContent = originalLabel;
    $("#gtkWaveButton").disabled = !state.runId;
  }
}

function eventText(row) {
  if (row.retire === 1) {
    if (row.mem_we === 1) return `DMEM[${HEX(row.mem_addr)}] ← ${HEX(row.mem_data)}`;
    if (((row.ir || 0) >> 12) === 0x2) return `DMEM[${HEX(row.dmem_addr)}] → ${HEX(row.dmem_rdata)}`;
    if (row.io_wr === 1 && row.io_ready === 1) return `OUT ${HEX(row.io_port)} ← ${HEX(row.io_wdata)}`;
    if (row.io_rd === 1 && row.io_ready === 1) return `IN ${HEX(row.io_port)} → ${HEX(row.io_rdata)}`;
    if (row.rf_we === 1) return `R${row.rf_addr} ← ${HEX(row.rf_data)}`;
    if (row.instruction === "HLT") return "Processor halted";
    return "Instruction retired";
  }
  if (row.io_rd === 1 || row.io_wr === 1) return row.io_ready === 0 ? "I/O wait · request held" : "I/O request";
  if (row.state_name === "FETCH") return "Instruction fetch";
  return "Execution cycle";
}

function setFrame(index) {
  if (!state.trace.length) return;
  state.frame = Math.max(0, Math.min(index, state.trace.length - 1));
  const row = state.trace[state.frame];
  $("#cycleSlider").value = String(state.frame);
  $("#cyclePosition").textContent = `${state.frame + 1} / ${state.trace.length}`;
  $("#cycleMetric").textContent = String(row.cycle ?? state.frame + 1);
  $("#pcMetric").textContent = HEX(row.pc);
  $("#instructionMetric").textContent = row.instruction || "unknown instruction";
  $("#stateMetric").textContent = row.state_name;
  $("#retireMetric").textContent = `${state.retiredPrefix[state.frame] || 0} retired`;
  $("#haltMetric").textContent = row.halted ? "HALTED" : "RUNNING";
  $("#haltMetric").style.color = row.halted ? "var(--green)" : "var(--text)";
  $("#aluA").textContent = HEX(row.alu_a);
  $("#aluB").textContent = HEX(row.alu_b);
  $("#aluResult").textContent = HEX(row.alu_result);
  const ioActive = row.io_wr === 1 || row.io_rd === 1;
  $("#ioPort").textContent = ioActive ? HEX(row.io_port) : "—";
  $("#ioData").textContent = row.io_wr ? HEX(row.io_wdata)
    : row.io_rd && row.io_ready ? HEX(row.io_rdata) : "—";
  $("#ioRequest").textContent = row.io_rd ? "READ" : row.io_wr ? "WRITE" : "IDLE";
  $("#ioReady").textContent = !ioActive || row.io_ready == null ? "—" : row.io_ready ? "YES" : "WAIT";
  const registerGrid = $("#registerGrid");
  registerGrid.replaceChildren();
  row.registers.forEach((value, index) => {
    const cell = node("div", `register-cell${state.lastRegisters && state.lastRegisters[index] !== value ? " changed" : ""}`);
    cell.append(node("span", "", `R${index}`), node("strong", "", HEX(value)));
    registerGrid.append(cell);
  });
  state.lastRegisters = row.registers.slice();
  const flagsGrid = $("#flagsGrid");
  flagsGrid.replaceChildren();
  for (const key of ["Z", "N", "C", "V"]) {
    const flag = node("span", `flag-cell${row.flags[key] ? " active" : ""}`, `${key} ${row.flags[key] == null ? "?" : row.flags[key]}`);
    flagsGrid.append(flag);
  }
  const lastRetirement = state.lastRetirementAt[state.frame];
  $("#retirementDetail").textContent = lastRetirement
    ? `cycle ${lastRetirement.cycle} · PC ${HEX(lastRetirement.retire_pc)} · ${lastRetirement.instruction}${lastRetirement.rf_we ? ` · R${lastRetirement.rf_addr} ← ${HEX(lastRetirement.rf_data)}` : ""}`
    : "No instruction has retired yet.";
  renderTimeline();
}

function renderTimeline(force = false) {
  const body = $("#timelineBody");
  if (force || body.children.length !== state.trace.length
      || (state.trace.length && !body.firstElementChild?.hasAttribute("data-frame-index"))) {
    body.replaceChildren();
    state.trace.forEach((row, index) => {
      const tr = node("tr", "");
      tr.dataset.frameIndex = String(index);
      tr.append(
        node("td", "mono", String(row.cycle ?? index + 1)),
        node("td", "mono", HEX(row.pc)),
        node("td", "mono", row.state_name),
        node("td", "mono", row.instruction),
        node("td", row.retire ? "retired" : "not-retired", row.retire ? "YES" : "—"),
        node("td", "", eventText(row))
      );
      body.append(tr);
    });
  }
  body.querySelector(".current-row")?.classList.remove("current-row");
  const currentRow = body.children[state.frame];
  if (!currentRow) return;
  currentRow.classList.add("current-row");
  const scrollContainer = body.closest(".timeline-table-scroll");
  if (!scrollContainer) return;
  const containerBounds = scrollContainer.getBoundingClientRect();
  const rowBounds = currentRow.getBoundingClientRect();
  const headerHeight = scrollContainer.querySelector("thead")?.getBoundingClientRect().height || 0;
  const visibleTop = containerBounds.top + headerHeight;
  if (rowBounds.top < visibleTop) {
    scrollContainer.scrollTop -= visibleTop - rowBounds.top;
  } else if (rowBounds.bottom > containerBounds.bottom) {
    scrollContainer.scrollTop += rowBounds.bottom - containerBounds.bottom;
  }
}

function playTrace() {
  if (!state.trace.length || state.playback) return;
  state.playback = setInterval(() => {
    if (state.frame >= state.trace.length - 1) {
      pauseTrace();
      return;
    }
    setFrame(state.frame + 1);
  }, 500);
}

function pauseTrace() {
  clearInterval(state.playback);
  state.playback = null;
}

function renderSpi() {
  const frame = state.spiFrames.at(-1);
  $("#spiTx").textContent = HEX(frame?.tx);
  $("#spiRx").textContent = HEX(frame?.rx);
  const divider = frame?.divider;
  $("#spiDivider").textContent = divider ?? "—";
  const period = $("#spiClockPeriod");
  period.hidden = divider == null;
  period.textContent = divider == null ? "" : `${2 * (divider + 1)} CPU cycles per SPI period`;
  const count = state.spiFrames.length;
  $("#spiTransferStatus").textContent = !frame
    ? (state.runId ? "No SPI transfer in the last run." : "No SPI transfer recorded yet.")
    : `${count} ${count === 1 ? "transfer" : "transfers"} recorded. Latest: ${frame.complete
      ? "complete (8 bits per wire)." : `incomplete (${frame.samples.length} of 8 bit positions sampled).`}`;
  const status = frame && state.trace.findLast(row => row.cycle >= frame.start_cycle
    && row.io_rd === 1 && row.io_ready === 1 && row.io_port === 0x51)?.io_rdata;
  $("#spiStatusBits").textContent = !frame ? "—" : status == null ? "Not read"
    : `${HEX(status)} · ${status & 1 ? "Busy" : "Idle"} · ${status & 2 ? "Reply ready" : "No unread reply"}`;
  const readback = frame?.readback;
  const readValue = $("#spiReadback");
  readValue.textContent = readback ? HEX(readback.byte)
    : frame?.rx_discarded ? "Reply discarded" : frame?.complete ? "Not read" : "—";
  readValue.classList.toggle("spi-value-note", !readback && !!frame?.complete);
  $("#spiReadCycle").textContent = readback ? `CPU cycle ${readback.cycle}` : "—";
  const lanes = $("#spiBitLanes");
  lanes.replaceChildren();
  for (const [wire, label] of [["mosi", "Sent (MOSI)"], ["miso", "Reply (MISO)"]]) {
    const lane = node("tr");
    const header = node("th", "", label);
    header.scope = "row";
    lane.append(header);
    for (let index = 0; index < 8; index += 1) {
      const sample = frame?.samples[index];
      const value = sample ? sample[wire] ?? "X" : "—";
      lane.append(node("td", `bit ${value === 1 ? "one" : ""}`, String(value)));
    }
    lanes.append(lane);
  }
}

function renderWaveSignalList() {
  const list = $("#waveSignalList");
  list.replaceChildren();
  $$(".wave-preset").forEach(button => { button.disabled = !state.waveform; });
  updateWavePresetButtons();
  if (!state.waveform) {
    list.append(node("p", "empty-cell", "Run an RTL simulation to load the VCD signal list."));
    return;
  }
  for (const signal of state.waveform.signals) {
    const label = node("label", `signal-option${signal.available ? "" : " unavailable"}`);
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.selectedWaves.has(signal.name) && signal.available;
    checkbox.disabled = !signal.available;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.selectedWaves.add(signal.name);
      else state.selectedWaves.delete(signal.name);
      state.selectedWavePreset = null;
      updateWavePresetButtons();
      drawWaveforms();
    });
    label.append(checkbox, node("span", "", signal.name));
    if (!signal.available) label.title = "Signal not found in generated VCD.";
    list.append(label);
  }
}

function updateWavePresetButtons() {
  $$(".wave-preset").forEach(button => {
    button.classList.toggle("active", button.dataset.wavePreset === state.selectedWavePreset);
  });
}

function selectWavePreset(preset) {
  const names = preset === "all"
    ? state.waveform?.signals.filter(signal => signal.available).map(signal => signal.name) || []
    : WAVE_PRESETS[preset];
  state.selectedWaves = new Set(names.filter(name =>
    state.waveform?.signals.some(signal => signal.name === name && signal.available)
  ));
  state.selectedWavePreset = preset;
  updateWavePresetButtons();
  renderWaveSignalList();
  drawWaveforms();
}

async function openWaveformInGtkWave(button) {
  if (!state.runId) return;
  button.disabled = true;
  try {
    const result = await api(`/api/runs/${state.runId}/gtkwave`, { method: "POST" });
    showToast(result.message, "success");
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    button.disabled = !state.runId;
  }
}

function waveformValue(signal, time) {
  let left = 0;
  let right = signal.transitions.length;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (signal.transitions[middle].time <= time) left = middle + 1;
    else right = middle;
  }
  return signal.transitions[left - 1]?.value ?? null;
}

function resetWaveView() {
  state.waveZoom = 1;
  state.waveOffset = 0;
  state.waveCursor = null;
  $("#zoomLabel").textContent = "1×";
  $("#waveScroll").value = "0";
  $("#waveReadout").textContent = "Select signals and move over the waveform to inspect values.";
}

function waveformWindow() {
  const maximum = Math.max(1, state.waveform?.end_time || 0);
  const size = maximum / state.waveZoom;
  const start = (maximum - size) * state.waveOffset / 100;
  return { start, size, end: start + size };
}

function drawWaveforms() {
  const canvas = $("#waveCanvas");
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const selected = state.waveform
    ? state.waveform.signals.filter(signal => signal.available && state.selectedWaves.has(signal.name))
    : [];
  const height = Math.max(248, selected.length * 25 + 38);
  canvas.style.height = `${height}px`;
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.floor(height * dpr);
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#12181e";
  ctx.fillRect(0, 0, rect.width, height);
  if (!selected.length || !state.waveform) {
    ctx.fillStyle = "#788692";
    ctx.font = "11px monospace";
    ctx.fillText("No selected signals available in the current VCD.", 18, 30);
    return;
  }
  const plotLeft = 42;
  const plotRight = Math.max(plotLeft + 1, rect.width - 12);
  const plotWidth = plotRight - plotLeft;
  const { start, size: windowSize, end } = waveformWindow();
  const xFor = time => plotLeft + ((time - start) / windowSize) * plotWidth;
  ctx.strokeStyle = "#35434f";
  ctx.lineWidth = 1;
  ctx.font = "8px monospace";
  for (let tick = 0; tick <= 5; tick += 1) {
    const x = plotLeft + (plotWidth * tick / 5);
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, height - 19);
    ctx.stroke();
    ctx.fillStyle = "#a3afb9";
    ctx.fillText(`${Math.round(start + windowSize * tick / 5)} ${state.waveform.timescale}`, x + 3, 10);
  }
  selected.forEach((signal, index) => {
    const y = 27 + index * 25;
    const scalar = signal.width === 1;
    ctx.strokeStyle = "#394752";
    ctx.beginPath();
    ctx.moveTo(plotLeft, y + 11);
    ctx.lineTo(plotRight, y + 11);
    ctx.stroke();
    const visible = signal.transitions.filter(item => item.time > start && item.time < end);
    if (scalar) {
      const points = [
        { time: start, value: waveformValue(signal, start) || "x" },
        ...visible,
        { time: end, value: waveformValue(signal, end) || "x" }
      ];
      for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex += 1) {
        const from = points[pointIndex];
        const to = points[pointIndex + 1];
        const levelY = value => value === "1" ? y + 2 : value === "0" ? y + 20 : y + 11;
        const color = from.value === "1" ? "#70aaff" : from.value === "0" ? "#c5d0da" : "#e5ba6b";
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xFor(from.time), levelY(from.value));
        ctx.lineTo(xFor(to.time), levelY(from.value));
        ctx.stroke();
        if (pointIndex < points.length - 2) {
          ctx.strokeStyle = "#e5ba6b";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(xFor(to.time), y + 1);
          ctx.lineTo(xFor(to.time), y + 21);
          ctx.stroke();
        }
      }
    } else {
      ctx.strokeStyle = "#8fc2ff";
      ctx.fillStyle = "#a9c8ea";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const busY = y + 10;
      ctx.moveTo(xFor(start), busY);
      for (const item of visible) {
        const x = xFor(item.time);
        ctx.lineTo(x, busY);
        ctx.moveTo(x, y + 4);
        ctx.lineTo(x + 4, busY);
        ctx.lineTo(x, y + 16);
        ctx.lineTo(x - 4, busY);
        ctx.closePath();
        ctx.moveTo(x + 4, busY);
        ctx.font = "8px monospace";
        ctx.fillText(item.value, x + 6, y + 8);
      }
      ctx.lineTo(plotRight, busY);
      ctx.stroke();
    }
  });
  if (state.waveCursor != null && state.waveCursor >= start && state.waveCursor <= end) {
    const x = xFor(state.waveCursor);
    ctx.strokeStyle = "#e5ba6b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, height - 18);
    ctx.stroke();
  }
}

function showWaveAt(event) {
  if (!state.waveform) return;
  const canvas = $("#waveCanvas");
  const bounds = canvas.getBoundingClientRect();
  const { start, size: windowSize } = waveformWindow();
  const x = Math.max(42, Math.min(bounds.width - 12, event.clientX - bounds.left));
  state.waveCursor = start + ((x - 42) / Math.max(1, bounds.width - 54)) * windowSize;
  const selected = state.waveform.signals.filter(signal => signal.available && state.selectedWaves.has(signal.name));
  const rowIndex = Math.floor((event.clientY - bounds.top - 27) / 25);
  const signal = selected[rowIndex];
  if (signal) {
    const value = waveformValue(signal, state.waveCursor);
    $("#waveReadout").textContent = `${signal.name}  ·  ${value ?? "no value"}  ·  t=${Math.round(state.waveCursor)} ${state.waveform.timescale}`;
  }
  drawWaveforms();
}

function parseVerificationRows(log, suite, success) {
  const matches = [];
  let activeBench = "";
  for (const line of log.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_.-]+)\s+(PASS|FAIL|ERROR|SKIP)\s*$/i);
    if (match) matches.push({ name: match[1], status: match[2].toUpperCase() });
    const bench = line.match(/^\$ (?:iverilog|vvp) (tb_[A-Za-z0-9_]+\.v)/);
    if (bench) activeBench = bench[1];
    const benchResult = line.match(/TESTBENCH: (PASS|FAIL)(?: \((\d+) errors\))?/);
    if (benchResult && activeBench) {
      matches.push({ name: activeBench, status: benchResult[1] });
    }
  }
  if (matches.length) return matches;
  if (suite === "lint") {
    return [
      { name: "dsd8_top", status: success ? "PASS" : "FAIL" },
      { name: "dsd8_spi_top", status: success ? "PASS" : "FAIL" }
    ];
  }
  return [{ name: VERIFY_LABELS[suite] || suite, status: success ? "PASS" : "FAIL" }];
}

const VERIFY_LABELS = {
  unit: "Unit test runner",
  integration: "Baseline + SPI integration",
  spi: "SPI master + top-level tests",
  conformance: "Local conformance runner",
  lint: "Verilator lint"
};

async function runVerification(suite, button) {
  const buttons = $$(".verify-runner");
  buttons.forEach(item => { item.disabled = true; });
  button.classList.add("loading");
  $("#verifyTitle").textContent = "Running verification…";
  $("#verifySummary").textContent = "WAIT";
  $("#testResultsBody").replaceChildren(node("tr", "", ""));
  $("#testResultsBody").firstChild.append(node("td", "empty-cell", "Process running; output will update when it completes."), node("td", ""));
  $("#verifyLog").textContent = "Starting allowlisted project command…";
  try {
    const result = await api("/api/verify", {
      method: "POST",
      body: JSON.stringify({ suite })
    });
    $("#verifyTitle").textContent = result.title;
    $("#verifyClassification").textContent = result.classification;
    $("#verifyLog").textContent = result.log || "(No output)";
    const rows = parseVerificationRows(result.log || "", suite, result.success);
    const body = $("#testResultsBody");
    body.replaceChildren();
    for (const row of rows) {
      const tr = node("tr");
      tr.append(
        node("td", "", row.name),
        node("td", row.status === "PASS" ? "test-pass" : row.status === "FAIL" || row.status === "ERROR" ? "test-fail" : "test-skip", row.status)
      );
      body.append(tr);
    }
    const passed = rows.filter(row => row.status === "PASS").length;
    const failed = rows.filter(row => row.status === "FAIL" || row.status === "ERROR").length;
    $("#verifySummary").textContent = `${passed} PASS · ${failed} FAIL · ${result.duration_seconds}s`;
    showToast(result.success ? `${result.title} completed successfully.` : `${result.title} reported failures.`, result.success ? "" : "error");
  } catch (error) {
    $("#verifyTitle").textContent = "Verification error";
    $("#verifySummary").textContent = "ERROR";
    $("#verifyLog").textContent = `${error.message}\n${error.log || ""}`;
    $("#testResultsBody").replaceChildren();
    const tr = node("tr");
    tr.append(node("td", "", error.message), node("td", "test-fail", "ERROR"));
    $("#testResultsBody").append(tr);
    showToast(error.message, "error");
  } finally {
    buttons.forEach(item => { item.disabled = false; });
    button.classList.remove("loading");
  }
}

const COMPONENTS = {
  pc: ["Program Counter", "Maintains the current 9-bit instruction address and advances or loads branch/jump targets.", "pc[8:0] · pc_en · pc_load · branch_addr"],
  imem: ["Instruction Memory", "The shared system loads the assembled program into a 512 × 16 read-only instruction memory.", "addr[8:0] · data[15:0] · IMAGE"],
  decoder: ["Instruction Decoder", "Reads the opcode and extracts the register numbers, immediate value, branch target or I/O port from the instruction. Decode is not a separate CPU state.", "opcode · rd · rs1 · rs2 · imm8 · addr9 · port"],
  control: ["Control Unit", "Sequences FETCH, EXECUTE and HALT. It decides when the PC and other state can update, and holds an I/O instruction until the bus is ready.", "pc_en · pc_load · rf_we · io_ready · retire"],
  registers: ["Register File", "Stores eight 8-bit registers. An instruction can write a value from the ALU, an immediate, data memory or an I/O read.", "ra1 · ra2 · rd1 · rd2 · we · wd"],
  alu: ["Arithmetic Logic Unit", "Takes operands from the register file and performs arithmetic, logic or shifts. It produces a result and condition flags.", "a · b · op · result · Z · N · C · V"],
  flags: ["Flags Register", "Stores the ALU condition flags used by conditional branches: zero, negative, carry and overflow.", "flags_we · flags_in · flags_out"],
  dmem: ["Data Memory", "A 256 × 8 byte-addressed RAM with combinational reads and synchronous writes.", "addr[7:0] · we · wdata · rdata"],
  peripherals: ["Peripheral Models", "The shared system includes board I/O, timer and SLOW_ECHO-style behavior; simulation harnesses also model UART devices.", "periph_port · periph_wdata · periph_rdata · periph_ready"],
  spi: ["SPI Master", "Port-mapped Mode 0 add-on. One byte is shifted MSB-first. TX waits while busy; the next transfer discards any unread reply.", "spi_sclk · spi_mosi · spi_miso · spi_cs_n · 0x50–0x53"],
  iobus: ["I/O Bus", "Routes IN and OUT to the selected port. IN takes a byte back to a register, OUT sends a register byte, and the ready signal tells the CPU the request is complete.", "io_port · io_rd · io_wr · io_ready · io_wdata · io_rdata"]
};

function chooseComponent(component) {
  const item = COMPONENTS[component];
  if (!item) return;
  $$(".arch-node").forEach(element => {
    element.setAttribute("aria-pressed", String(element.dataset.component === component));
  });
  $$(".arch-links [data-connects]").forEach(link => {
    link.classList.toggle("connected", link.dataset.connects.split(" ").includes(component));
  });
  $("#componentTitle").textContent = item[0];
  $("#componentDescription").textContent = item[1];
  const signals = $("#componentSignals");
  signals.replaceChildren();
  item[2].split(" · ").forEach(signal => signals.append(node("span", "", signal)));
}

function bindEvents() {
  $("#sourceEditor").addEventListener("input", () => {
    $("#exampleSelect").selectedIndex = -1;
    updateSourceCount();
    setFeedback("");
  });
  $("#sourceEditor").addEventListener("scroll", () => {
    $("#sourceLineNumbers").scrollTop = $("#sourceEditor").scrollTop;
  });
  $("#exampleSelect").addEventListener("change", event => {
    const example = state.examples.find(item => item.id === event.target.value);
    if (example) loadExample(example);
  });
  $("#spiRxInput").addEventListener("input", event => event.target.removeAttribute("aria-invalid"));
  $("#assembleButton").addEventListener("click", assembleSource);
  $("#runButton").addEventListener("click", () => runProgram());
  $("#timelineBody").addEventListener("click", event => {
    const row = event.target.closest("tr[data-frame-index]");
    if (row) setFrame(Number(row.dataset.frameIndex));
  });
  $("#playButton").addEventListener("click", playTrace);
  $("#pauseButton").addEventListener("click", pauseTrace);
  $("#stepButton").addEventListener("click", () => { pauseTrace(); setFrame(state.frame + 1); });
  $("#resetButton").addEventListener("click", () => { pauseTrace(); setFrame(0); });
  $("#cycleSlider").addEventListener("input", event => { pauseTrace(); setFrame(Number(event.target.value)); });
  $("#zoomIn").addEventListener("click", () => { state.waveZoom = Math.min(32, state.waveZoom * 2); $("#zoomLabel").textContent = `${state.waveZoom}×`; drawWaveforms(); });
  $("#zoomOut").addEventListener("click", () => { state.waveZoom = Math.max(1, state.waveZoom / 2); $("#zoomLabel").textContent = `${state.waveZoom}×`; drawWaveforms(); });
  $$(".wave-preset").forEach(button => button.addEventListener("click", () => selectWavePreset(button.dataset.wavePreset)));
  $("#gtkWaveButton").addEventListener("click", event => openWaveformInGtkWave(event.currentTarget));
  $("#waveScroll").addEventListener("input", event => { state.waveOffset = Number(event.target.value); drawWaveforms(); });
  $("#waveCanvas").addEventListener("mousemove", showWaveAt);
  $("#waveCanvas").addEventListener("mouseleave", () => { state.waveCursor = null; drawWaveforms(); });
  $$(".verify-runner").forEach(button => button.addEventListener("click", () => runVerification(button.dataset.suite, button)));
  $$(".arch-node").forEach(component => {
    component.addEventListener("click", () => chooseComponent(component.dataset.component));
    component.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        chooseComponent(component.dataset.component);
      }
    });
  });
  $("#closeDoc").addEventListener("click", () => { $("#docViewer").hidden = true; });
  window.addEventListener("resize", drawWaveforms);
}

async function start() {
  bindEvents();
  setTraceControlsEnabled(false);
  renderExecutionPlaceholders();
  chooseComponent("pc");
  renderSpi();
  await Promise.all([
    loadHealth(),
    loadExamples().catch(error => showToast(error.message, "error")),
    loadDocs().catch(error => showToast(error.message, "error"))
  ]);
}

start();
