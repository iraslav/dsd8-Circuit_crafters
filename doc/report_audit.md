# Web-page report audit — requirement compliance matrix

Audited 2026-11-28 against the instructor's Web-page Report Requirement, by
inspecting the actual `report/index.html` (17 sections, 7 figures, 9 tables,
17 resolving navigation anchors, tag-balanced HTML) and the supporting
documents. Status values: **Complete** (evidence present in the report),
**Pending** (honestly marked awaiting external input), **Incomplete** (was
incomplete and has now been fixed).

## Required report sections

| Req | Requirement | Report section | Evidence present | Status | Correction applied |
|---|---|---|---|---|---|
| 1 | Introduction | §1 | project scope, frozen-ISA summary, measured KPI strip | Complete | — |
| 2 | Team and delegation of tasks | §2 | A/B/C ownership table; members Khan Muhammad, Ali Hyder Khan, Mohsin Ali Raza; A/B/C mapping marked pending | Complete | — |
| 3 | Project implementation Gantt chart | §3, Figure 2 | phases M1–M6 + filter/dashboard + video prep; planned course weeks W11–W16; completion status via legend | Complete | caption now states the schedule is **planned** (per-phase calendar dates were not recorded) — no invented dates |
| 4 | Tools used incl. ModelSim, VS Code, EDA Playground | §4 | Icarus/Verilator/Python/scipy/FastAPI/React/VS Code/Git table; honest note that ModelSim and EDA Playground were not used | Complete | — |
| 5 | System Design Requirements | §5 | flags (R15), R3, R6/R7, R18, R22/R23, R19–R21 with measured evidence | Complete | — |
| 6 | Introduction to the Tunable Digital Filter | §6 | software-DSP-in-dashboard statement, engine, presets/CSV, visualisations, measured attenuation table (0 / 3.01 / 39.69 dB), stability, possible improvements | Complete | added "possible filter improvements" paragraph |
| 7 | Process of Development | §7 | pipeline-first narrative incl. the three pre-existing pipeline defects | Complete | — |
| 8 | Module-by-module implementation and gradual integration | §8 + §8.1–§8.3 | 7-stage table; golden-model explanation; five measured timing diagrams; coverage summary table | Complete | added §8.1 (golden-model explanation), §8.2 (measured timing figures 3–7), §8.3 (coverage summary + explicit T01–T40 statement) |
| 9 | Reported bugs and resolutions, with actual Git examples | §9 | 5 symptom/root-cause rows from the 18-entry log; **Git evidence table** citing commits 9281e40 / 7043930 / deae403 / 5e8fc3e | Complete | count corrected 13 → 18; Git evidence table added |
| 10 | Testbench design strategy | §10 | self-checking convention, independence, golden-diff at unit scale, constrained-random + coverage, measured handshake | Complete | — |
| 11 | Performance on our own testbenches | §11 | KPI strip + per-program measured table (retired/cycles/CPI/what differs); bottlenecks; processor improvements | Complete | added 5-program comparison table |
| 12 | Performance on other teams' testbenches | §12 | honest pending note (not exchanged yet; our TBs are handover-ready) | Pending (external) | — |
| 13 | Key takeaways, development cycle, challenges and solutions | §13–§15 | four takeaways; development-cycle reflection; four challenges with solutions | Complete | — |

## Additional mandatory requirements

| Req | Requirement | Report section | Evidence present | Status | Correction applied |
|---|---|---|---|---|---|
| A | System illustration: architecture, connections, timing diagrams | §1 Figure 1 (block diagram + connections); §8 Figures 3–7 | 7 captioned figures total | Complete | added five **measured** timing diagrams (see below) |
| B | Lessons learned from actual development | §13, §15 | pipeline-first, trace-as-contract, ISA cost counted, race characterisation — all real incidents | Complete | — |
| C | References incl. tools/libraries actually used | §16 | numbered [1]–[9]; supporting-documents link list (10 relative links, verified resolving) | Complete | reformatted consistently; supporting-document links added |
| D | Quantified discussion | §11 (CPI/total cycles/per-program/stalls/bottlenecks), §6 (filter performance + processing time), §11+§6 (improvements) | 1.002–1.20 CPI table; stall measurements; filter attenuation + ms | Complete | per-program comparison table added; filter improvements added |
| E | 5–10-minute demonstration video deliverable | §17 note + doc/demo_video_script.md | ordered 10-segment script with timings | Complete | referenced from the report conclusion |

## Technical requirements

| Req | Requirement | Report section | Evidence | Status | Correction applied |
|---|---|---|---|---|---|
| 1 | Actual timing diagrams for LDI, ADD, LD/ST, branches, IN/OUT | §8.2, Figures 3–7 | generated from the measured per-cycle log of a real iverilog run (program: LDI/ADD/ST/LD/CMP/BEQ/IN/OUT/HLT); includes real stall cycles (1 and 3) and the measured V=1 overflow flag | Complete | five figures generated from simulation data, replacing the single hand-drawn figure |
| 2 | Microarchitecture and control flow explained | §1, §8, design report | single-cycle + I/O wait; control flow in the timing figures; design report §1–§2 | Complete | — |
| 3 | Actual RTL simulation and testbench results | §1 KPIs, §11, §10 | 11/11 unit, 10/10 student, 2/2 conformance, 5/5 demos, 12,136 ALU vectors, lint clean | Complete | — |
| 4 | How golden-model comparison works | §8.1 | same hex image on RTL + dsd8sim; ten-field trace per retired instruction; diff = pass criterion | Complete | added |
| 5 | 11 unit tests + 10 student tests with coverage purpose | §8.3 table, §10 | per-module coverage purpose; S01–S10 purposes | Complete | added coverage summary table |
| 6 | Available conformance vs unavailable T01–T40 | §8.3 note, §11 | "two available samples pass; T01–T40 not distributed and not claimed" | Complete | explicit statement added to §8.3 |
| 7 | Filter = software DSP in dashboard, not a Verilog peripheral | §6 | "no filter RTL exists; frozen interfaces untouched" | Complete | — |
| 8 | Filter implementation, parameters, processing, response, measured results | §6 | SOS methods + defaults, presets/CSV, response/FFT, attenuation table, processing ms, stability | Complete | — |
| 9 | Actual team names | §2, header | three members present | Complete | names added (previous pass) |
| 10 | No invented individual contributions | §2 | A/B/C mapping marked "to be confirmed by the team at the oral defence" | Pending (team input) | — |
| 11 | No invented partner results / dates / measurements / references | §3, §12 | Gantt labelled planned; §12 honest pending | Complete | Gantt caption corrected |

## Gantt chart check

Phases (M1–M6 + filter/dashboard + video prep) with planned start/end weeks
(W11–W16 columns) and completion status (legend + caption). **Correction
applied:** the caption now explicitly states that per-phase calendar dates were
not recorded and the chart is a *planned* schedule — no invented dates.

## Structural quality checks (measured)

- 17 numbered sections; navigation anchors all resolve.
- 7 figures, all with numbered captions; 9 tables.
- HTML tag balance: clean (void-tag aware); one duplicate empty section and
  one unclosed `<b>` introduced during patching were found and fixed.
- Encoding normalised to UTF-8 (a cp1252 write failure mid-edit truncated the
  file once; restored from git and regenerated).
- Responsive: media query at 760 px collapses the two-column grid.
