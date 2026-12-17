# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/rinu2347-max/iban-validator-2/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/rinu2347-max/iban-validator-2/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

A bulk IBAN checksum validator built for raw CPU speed. It reads one IBAN
candidate per line and prints exactly one verdict line per candidate —
nothing else. `main.ts` is the harness entrypoint (plain JavaScript syntax,
runs directly under Node 24); `main.mjs` is the identical program for
runtimes without type stripping. Both produce byte-identical output.

## Running it

From stdin to stdout:

```sh
printf 'GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 01\n12345\n' | node main.ts
# GB VALID
# DE INVALID
# XX INVALID

node main.mjs < candidates.txt > verdicts.txt
```

File mode: if `/input` contains one or more `<id>.in` files, each one is
processed to `/output/<id>.out` (the output directory is created if needed)
and stdin is ignored. With no `.in` file present, the program falls back to
stdin/stdout as above.

Requirements: Node 24 for `main.ts` (native type stripping); `main.mjs`
runs on any modern Node with ES modules. No dependencies.

## Exact rules

- One candidate per line. Lines end with LF or CRLF; a final line without a
  trailing newline is still processed, and a trailing newline does not
  create an extra empty candidate. Empty input (0 bytes) produces no output.
- Only the space byte `0x20` is stripped, wherever it appears (leading,
  trailing, or between any characters). Tabs and every other byte are not
  stripped: they are illegal characters and make the candidate invalid.
- After stripping spaces, the first two characters are uppercased to form
  the country code `<CC>` when both are ASCII letters. Otherwise the output
  uses `XX` (for example `12345`, an empty line, or a line starting with a
  tab). An illegal character later in the line does not change the country
  code: `GB82<TAB>...` still reports `GB INVALID`.
- A candidate is `VALID` if and only if, after stripping spaces and
  uppercasing:
  - its length is between 15 and 34 characters inclusive,
  - it matches `^[A-Z]{2}[0-9]{2}[A-Z0-9]+$` (two letters, two check
    digits, then alphanumerics only),
  - moving the first four characters to the end, expanding letters to
    numbers (`A`=10 … `Z`=35), gives a number congruent to 1 modulo 97.
- Output per candidate is exactly `<CC> VALID` or `<CC> INVALID`, one per
  line, LF-terminated. Nothing is written to stderr on success.
- A carriage return is only special as part of a CRLF line ending. A `\r`
  anywhere else — in the middle of a line, or alone at end of file — is an
  illegal character.

## How it is fast

The whole input is read once into a `Buffer` (`readFileSync`) and scanned
byte by byte in a single pass; there is no per-line string allocation, no
regular expression, and no `BigInt` anywhere in the hot path.

- A 256-entry `VAL` table maps each byte to its checksum value (digits
  0–9, letters of either case 10–35, everything else 255 = illegal).
- A precomputed `MOD97` table turns each checksum step into one lookup:
  `r = MOD97[r * 10 + d]` for a digit, `r = MOD97[r * 100 + v]` for a
  letter.
- The body (normalized positions 5 onwards) is folded into the running
  remainder *during* the scan. Only the first four normalized bytes are
  kept — for the country code, the check-digit pattern test, and the final
  four fold steps at end of line.
- A line whose normalized length passes 34 is already invalid, so the rest
  of it is skipped with `Buffer.indexOf` (native memchr) instead of being
  scanned byte by byte.
- Output goes into a preallocated `Buffer` that doubles only if it ever
  fills (short junk lines produce more output bytes than input bytes), and
  is written out in a single write loop at the end.

## Edge cases

| Input line | Output | Why |
| --- | --- | --- |
| `GB82 WEST 1234 5698 7654 32` | `GB VALID` | spaces stripped, checksum 1 mod 97 |
| `gb82 west 1234 5698 7654 32` | `GB VALID` | case-insensitive, CC uppercased |
| `  G B 8 2 W E S T ...` | `GB VALID` | spaces anywhere are stripped |
| `DE89 3704 0044 0532 0130 01` | `DE INVALID` | checksum not 1 mod 97 |
| `12345` | `XX INVALID` | first two characters are not letters |
| *(empty line)* / spaces only | `XX INVALID` | no country code, too short |
| `G` | `XX INVALID` | fewer than two initial letters |
| `GBA2 WEST ...` / `GB2A WEST ...` | `GB INVALID` | check digits must be digits |
| `GB82 WEST ... 3!` | `GB INVALID` | illegal character in body |
| `GB82<TAB>WEST ...` | `GB INVALID` | tab is illegal, CC still `GB` |
| `<TAB>GB82 WEST ...` | `XX INVALID` | first character is not a letter |
| 14 characters, correct checksum | `DE INVALID` | below minimum length 15 |
| 15 characters, correct checksum | `NO VALID` | minimum length |
| 34 characters, correct checksum | `DE VALID` | maximum length |
| 35 characters, correct checksum | `DE INVALID` | above maximum length 34 |
| `GB82 WEST ... 32\r\n` | `GB VALID` | CRLF is a line ending |
| `GB82 WEST\r1234 ...` | `GB INVALID` | lone `\r` is an illegal character |
| last line with no newline | processed normally | EOF ends the line |
| empty input (0 bytes) | *(no output)* | no candidates |

## Verification

Tested on Node v24.22.1:

- The official sample (`GB82 WEST 1234 5698 7654 32`,
  `DE89 3704 0044 0532 0130 01`, `12345`) prints
  `GB VALID` / `DE INVALID` / `XX INVALID`.
- Known-valid IBANs `GB29 NWBK 6016 1331 9268 19` and
  `DE89 3704 0044 0532 0130 00` print `VALID`.
- 24 directed edge-case checks covering lowercase, random spacing, lengths
  14/15/34/35 (each built with correct check digits so length alone
  decides), letters in the check-digit positions, illegal characters,
  tabs, empty and spaces-only lines, CRLF, a lone CR in the middle and at
  EOF, a missing final newline, and empty input — all passed.
- Fuzzed against an independent reference implementation (string handling
  plus `BigInt` modulo): 24,000 generated lines — mutations of valid IBANs,
  random byte soup including tabs and CRs, and IBAN-shaped strings of
  length 12–37 with random or correct check digits, joined with mixed
  LF/CRLF endings. Output matched the reference byte for byte.
- File mode verified end to end: `/input/case1.in` produced
  `/output/case1.out` with the expected verdicts.
- `main.ts` and `main.mjs` produced identical output (same SHA-256) on the
  1,000,000-line benchmark input below.

## Benchmark

1,000,000 mixed lines (27,000,000 input bytes: mostly valid spaced IBANs,
plus compact valid, bad-checksum, lowercase, short junk, and overlong
lines), fed through stdin with stdout captured, process startup included,
Node v24.22.1 in a shared-CPU container:

| Entrypoint | Median wall time | Throughput |
| --- | --- | --- |
| `node main.ts` (7 runs) | 442.5 ms | ≈2,259,726 lines/s, 58.2 MB/s input |
| `node main.mjs` (5 runs) | 354.2 ms | ≈2,823,081 lines/s, 72.7 MB/s input |

The two programs are byte-identical; the gap is Node's `.ts` type-stripping
loader, not the validator (empty-input startup alone measured a 170.5 ms
median for `main.ts` versus 93.6 ms for `main.mjs` in this container).
Output was 9,398,000 bytes with SHA-256 beginning `ac826f0fdeb1baee` for
both entrypoints. Absolute numbers will differ on other hardware; the
single-pass table-driven design is what carries over.

## Troubleshooting

- **`XX INVALID` for a line that looks fine** — the first two non-space
  characters must both be ASCII letters. A leading tab, digit, or byte
  order mark makes the country code `XX`.
- **Everything `INVALID` after copying from a spreadsheet** — tabs are not
  stripped, only `0x20` spaces. Convert tabs to spaces or remove them.
- **A valid IBAN reports `INVALID` with Windows line endings** — CRLF is
  handled, but a lone `\r` (old Mac endings, or a stray CR inside the line)
  is an illegal character. Convert lone CRs to LF.
- **No output at all** — the input was empty, or `/input` contains a `.in`
  file, in which case verdicts go to `/output/<id>.out` and stdin is
  ignored. Remove the `.in` files to return to stdin/stdout mode.
- **`node main.ts` fails on an old Node** — `.ts` entrypoints need Node 24
  (or a version with type stripping enabled). Use `node main.mjs` instead;
  behavior is identical.

## Files

- `main.ts` — harness entrypoint, run with `node main.ts` (Node 24).
- `main.mjs` — the identical program as a plain ES module.
- `.makefun/owner.json` — make.fun payout wallet for this entry.

## License

MIT — see [LICENSE](LICENSE).
