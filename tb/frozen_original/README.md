# Frozen instructor original

`tb_dsd8.v` in this directory is a byte-identical copy of the instructor's
frozen conformance harness **as received** (never modified by the team).
It is preserved so the change made to the team's local working copy
(`sim/tb_dsd8_fixed.v`) can be diffed and reverted.

Verify with:  git diff --no-index tb/frozen_original/tb_dsd8.v tb/tb_dsd8.v
(the live file tb/tb_dsd8.v also remains unmodified by the team)
