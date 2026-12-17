import {
  readFileSync,
  writeFileSync,
  writeSync,
  readdirSync,
  mkdirSync,
} from "node:fs";

// VAL[byte]: digit -> 0..9, letter (either case) -> 10..35, else 255.
const VAL = new Uint8Array(256).fill(255);
for (let c = 48; c <= 57; c++) VAL[c] = c - 48;
for (let c = 65; c <= 90; c++) VAL[c] = c - 55;
for (let c = 97; c <= 122; c++) VAL[c] = c - 87;

// MOD97[x] = x % 97 for every argument the folder can produce:
// digit step r*10+d (r <= 96, d <= 9) and letter step r*100+v (v <= 35),
// so the largest index is 96*100+35 = 9635.
const MOD97 = new Uint8Array(9636);
for (let i = 0; i < 9636; i++) MOD97[i] = i % 97;

function processBuffer(buf) {
  const val = VAL;
  const mod = MOD97;
  const n = buf.length;
  let cap = n + 64;
  if (cap < 1024) cap = 1024;
  let out = Buffer.allocUnsafe(cap);
  let outLen = 0;
  let i = 0;

  while (i < n) {
    let len = 0; // normalized length: bytes other than 0x20 spaces
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let r = 0; // mod-97 of the body (normalized positions >= 4), folded live
    let bad = 0; // illegal byte in the body, or line longer than 34

    while (i < n) {
      const c = buf[i++];
      if (c > 32) {
        // ordinary candidate byte (illegal ones are caught via VAL)
      } else if (c === 32) {
        continue; // spaces are stripped, wherever they appear
      } else if (c === 10) {
        break; // LF ends the line
      } else if (c === 13 && i < n && buf[i] === 10) {
        i++; // CRLF ends the line
        break;
      }
      // Anything reaching here is one normalized character: a byte > 32,
      // a tab or other control byte, or a CR not followed by LF.
      if (len < 4) {
        if (len === 0) b0 = c;
        else if (len === 1) b1 = c;
        else if (len === 2) b2 = c;
        else b3 = c;
      } else {
        const v = val[c];
        if (v === 255) bad = 1;
        else if (v < 10) r = mod[r * 10 + v];
        else r = mod[r * 100 + v];
      }
      len++;
      if (len > 34) {
        // Already invalid whatever follows: skip the rest of the line.
        const nl = buf.indexOf(10, i);
        i = nl === -1 ? n : nl + 1;
        bad = 1;
        break;
      }
    }

    if (outLen + 11 > cap) {
      cap *= 2;
      const bigger = Buffer.allocUnsafe(cap);
      out.copy(bigger, 0, 0, outLen);
      out = bigger;
    }

    const v0 = val[b0];
    const v1 = val[b1];
    if (len >= 2 && v0 >= 10 && v0 !== 255 && v1 >= 10 && v1 !== 255) {
      out[outLen++] = b0 & 223; // uppercase the country code
      out[outLen++] = b1 & 223;
    } else {
      out[outLen++] = 88; // X
      out[outLen++] = 88; // X
    }
    out[outLen++] = 32; // space

    let valid = false;
    if (bad === 0 && len >= 15 && len <= 34) {
      const v2 = val[b2];
      const v3 = val[b3];
      if (v0 >= 10 && v0 !== 255 && v1 >= 10 && v1 !== 255 && v2 < 10 && v3 < 10) {
        // Append the first four characters to the body, as IBAN requires.
        r = mod[r * 100 + v0];
        r = mod[r * 100 + v1];
        r = mod[r * 10 + v2];
        r = mod[r * 10 + v3];
        valid = r === 1;
      }
    }

    if (valid) {
      out[outLen++] = 86; // V
      out[outLen++] = 65; // A
      out[outLen++] = 76; // L
      out[outLen++] = 73; // I
      out[outLen++] = 68; // D
    } else {
      out[outLen++] = 73; // I
      out[outLen++] = 78; // N
      out[outLen++] = 86; // V
      out[outLen++] = 65; // A
      out[outLen++] = 76; // L
      out[outLen++] = 73; // I
      out[outLen++] = 68; // D
    }
    out[outLen++] = 10; // LF
  }

  return out.subarray(0, outLen);
}

let inputFiles = [];
try {
  inputFiles = readdirSync("/input").filter((name) => name.endsWith(".in"));
} catch {
  inputFiles = [];
}

if (inputFiles.length > 0) {
  mkdirSync("/output", { recursive: true });
  for (const name of inputFiles) {
    const data = readFileSync("/input/" + name);
    writeFileSync("/output/" + name.slice(0, -3) + ".out", processBuffer(data));
  }
} else {
  const out = processBuffer(readFileSync(0));
  let off = 0;
  while (off < out.length) {
    off += writeSync(1, out, off, out.length - off);
  }
}
