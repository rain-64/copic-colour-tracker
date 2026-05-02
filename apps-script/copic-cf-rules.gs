// Copic Colour Tracker
// Copyright (c) 2026 Rain64 (https://github.com/rain-64)
// Licensed under CC BY-NC-SA 4.0. See LICENSE for the full terms.
//
// Hex values and Copic colour codes are factual data, not subject to
// copyright, and not affected by this licence.

/**
 * Copic Colour Tracker — manage conditional formatting, borders, and checkbox
 * state for marker cells in the SHEET_NAME tab.
 *
 * Functions:
 *   dryRun()          Preview which CF rules would be added without modifying
 *                     the sheet. Logs covered codes and a per-rule list.
 *   apply()           Add CF rules for marker cells that don't have one yet.
 *                     Skips cells already covered. Existing rules are preserved.
 *   dumpRuleColors()  Print every marker code's actual rule background hex,
 *                     formatted for paste-back into COPIC_HEX. Pulls FROM
 *                     sheet TO script (read-only on the sheet).
 *   dumpRuleStyles()  Print "code,bg,fg" for every rule. Use to inspect the
 *                     pairing of background and font colours.
 *   syncRules()       Pushes COPIC_HEX values to the sheet's existing CF rules
 *                     where they differ. Updates background and recomputes text
 *                     colour using the TONAL algorithm (same hue family as bg).
 *   syncRulesDryRun() Preview which rules syncRules() would update.
 *   syncRulesBinary() Same as syncRules but uses the BINARY black/white text
 *                     rule. Markers in the hardcoded WHITE_SET get white text;
 *                     everything else gets black. Use this to A/B compare
 *                     against the tonal style.
 *   syncRulesBinaryDryRun() Preview the binary variant.
 *   applyBorders()    Draw a thin coloured frame around every (checkbox + code)
 *                     pair. Frame colour comes from the existing CF rule
 *                     background, falling back to COPIC_HEX.
 *   applyUntickedTextColors()
 *                     Set each code cell's underlying font colour for the
 *                     unticked state. Strict dichotomy: tonal-fg if dark
 *                     enough on white, else the marker's bg colour.
 *   tickAll()         Tick every checkbox in the ACTIVE tab.
 *   untickAll()       Untick every checkbox in the ACTIVE tab.
 *   createCiaoTab()   Build a "Ciao" tab as a compacted subset of Sketch
 *                     (180-marker Ciao range), with all the same visual setup.
 *   createClassicTab() Build a "Classic" tab as a compacted subset of Sketch
 *                     (213-marker Classic range), same visual setup.
 *
 * COPIC_HEX provenance:
 *   - 283 codes were cross-validated between swatchtool.com/copic and
 *     blog.paigeedraw.com (both sources agreed).
 *   - 13 codes were eyedropped from copic.jp/en/about/color-system/ (BG90, BG93,
 *     E44, E47, E53, E55, E71, E74, E97, E99, YR27, plus G46 and R14 — the
 *     latter two replaced earlier values that didn't match the canonical swatch).
 *   - 11 codes were originally magenta placeholders, now sourced from the
 *     sheet's existing rule colours via dumpRuleColors() (BG05, BG07, BG09,
 *     BG10, BV000, BV0000, BV08, BV31, RV09, RV91, RV93).
 *   - 1 code was synced from sheet rule (YG13).
 *   - 8 fluorescent codes (FB, FBG, FG, FRV, FV, FY, FYG, FYR) sourced from
 *     sheet rules after widening the regex to accept letter-only codes.
 *   - 49 codes (the four grey lines plus achromatics 0/100/110) come from
 *     paigeedraw alone.
 *
 * Text colour:
 *   - Tonal: same hue family as the bg, opposite lightness extreme. Direction
 *     chosen by WCAG luminance (lum > 0.20 darkens, else lightens to L=0.85).
 *     Darken magnitude is a base -0.40 shift plus a saturation-weighted boost
 *     for very light bgs (above L=0.75) so pale yellows etc. get readable
 *     dark text rather than another pale tint.
 *   - TEXT_OVERRIDE map below holds per-marker explicit choices.
 *
 * Caveats:
 *   - apply() never deletes existing rules; it only appends new ones.
 *   - tickAll() / untickAll() act on every cell whose value is a boolean
 *     (i.e. every checkbox in the sheet), not just marker checkboxes.
 */

const SHEET_NAME = 'Sketch';
const CHECKBOX_COL_OFFSET = -1; // checkbox sits one column left of the code

// Match LETTERS+DIGITS (BV04, R29), LETTERS-DIGITS (C-10, N-10), pure digits
// (0/100/110), or letter-only fluorescent codes starting with F (FB, FBG, FYR, FRV).
const CODE_RE = /^([A-Z]{1,3}-?\d{1,4}|\d{1,3}|F[A-Z]{1,2})$/;

// Per-marker text colour overrides. If a code isn't here, the tonal algorithm
// in tonalText_ decides. Add entries like  "R29": "#ffffff",  to override.
const TEXT_OVERRIDE = {};

// Per-marker border colour overrides for applyBorders(). If a code isn't here,
// applyBorders uses the rule's background, falling back to COPIC_HEX[code].
// Use this for markers whose fill is too pale to read as a frame.
const BORDER_OVERRIDE = {
  "0": "#000000",  // Colorless Blender — white fill; use black so the frame is visible
};

// Per-marker unticked-state text colour overrides for applyUntickedTextColors().
// Used only for cases the dichotomy can't handle cleanly.
const UNTICKED_OVERRIDE = {
  "0": "#000000",  // Colorless Blender — white bg, near-white tonal-fg; force black so the code is readable
};

// Markers whose ticked-state CF rule should ALSO apply bold formatting. Used
// for cells where the colour change is too subtle to read (notably the
// blender "0", which keeps a white fill when ticked).
const BOLD_WHEN_TICKED = new Set(['0']);

const COPIC_HEX = {
  // Achromatic
  "0": "#ffffff",  // single source (paigeedraw)
  "100": "#312b2b",  // single source (paigeedraw)
  "110": "#030708",  // single source (paigeedraw)

  // B (Blue)
  "B00": "#ddf0f4",
  "B000": "#e6f4f5",
  "B0000": "#f0f9fe",
  "B01": "#d6eef2",
  "B02": "#b3e3f1",
  "B04": "#73cfe6",
  "B05": "#40c5e6",
  "B06": "#00b3e6",
  "B12": "#c8e6f0",
  "B14": "#71cfeb",
  "B16": "#00bcea",
  "B18": "#1d8acb",
  "B21": "#dbedf9",
  "B23": "#92c2e8",
  "B24": "#8acef3",
  "B26": "#65b3e3",
  "B28": "#196db6",
  "B29": "#0177c1",
  "B32": "#e2eff7",
  "B34": "#82c3ed",
  "B37": "#156fa4",
  "B39": "#2b64a9",
  "B41": "#e2f0fb",
  "B45": "#75c0ea",
  "B52": "#adcddc",
  "B60": "#dae1f3",
  "B63": "#a7bbe0",
  "B66": "#6888c5",
  "B69": "#2165ae",
  "B79": "#3b479d",
  "B91": "#d5e2eb",
  "B93": "#95c1da",
  "B95": "#60c5cf",
  "B97": "#457a9a",
  "B99": "#0f547e",

  // BG (Blue-Green)
  "BG000": "#e5f4ed",
  "BG0000": "#eff8f3",
  "BG01": "#c7e6fa",
  "BG02": "#c6e8ea",
  "BG05": "#92d3e6",  // sourced from sheet rule
  "BG07": "#1db8ce",  // sourced from sheet rule
  "BG09": "#02accc",  // sourced from sheet rule
  "BG10": "#dcf0ef",  // sourced from sheet rule
  "BG11": "#ceebf1",
  "BG13": "#c4e7e9",
  "BG15": "#a0d9d2",
  "BG18": "#37c0b0",
  "BG23": "#bde5dd",
  "BG32": "#bce2d7",
  "BG34": "#a3dad7",
  "BG45": "#afdfdf",
  "BG49": "#00b6b9",
  "BG53": "#accfd1",
  "BG57": "#64bebe",
  "BG70": "#daecee",
  "BG72": "#74b8bb",
  "BG75": "#59918e",
  "BG78": "#49706b",
  "BG90": "#e3e2ce",  // eyedropped from copic.jp
  "BG93": "#c9cdc4",  // eyedropped from copic.jp
  "BG96": "#81a291",
  "BG99": "#6e9b87",

  // BV (Blue-Violet)
  "BV00": "#e0dced",
  "BV000": "#eae7f2",  // sourced from sheet rule
  "BV0000": "#e8e6f4",  // sourced from sheet rule
  "BV01": "#c4c9e6",
  "BV02": "#aab8db",
  "BV04": "#7c97ce",
  "BV08": "#9e7fb7",  // sourced from sheet rule
  "BV11": "#d4d2e8",
  "BV13": "#8491c8",
  "BV17": "#6e84bd",
  "BV20": "#cfdbf1",
  "BV23": "#b1c0dd",
  "BV25": "#8184a7",
  "BV29": "#384558",
  "BV31": "#eae7f2",  // sourced from sheet rule
  "BV34": "#9fa7bc",

  // C (Cool Grey)
  "C0": "#e0e7ed",  // single source (paigeedraw)
  "C00": "#e0e7ed",  // single source (paigeedraw)
  "C1": "#dae3e8",  // single source (paigeedraw)
  "C10": "#202b31",  // single source (paigeedraw)
  "C2": "#ccd7dd",  // single source (paigeedraw)
  "C3": "#c1ccd2",  // single source (paigeedraw)
  "C4": "#92a0ab",  // single source (paigeedraw)
  "C5": "#92a0ab",  // single source (paigeedraw)
  "C6": "#637079",  // single source (paigeedraw)
  "C7": "#637079",  // single source (paigeedraw)
  "C8": "#535d66",  // single source (paigeedraw)
  "C9": "#3c474d",  // single source (paigeedraw)

  // E (Earth)
  "E00": "#fdf3ea",
  "E000": "#fef5ee",
  "E0000": "#fffaf4",
  "E01": "#ffeee4",
  "E02": "#feece0",
  "E04": "#e4bcc4",
  "E07": "#cc816a",
  "E08": "#ca6553",
  "E09": "#d96a4f",
  "E11": "#fee9d6",
  "E13": "#e9c5af",
  "E15": "#fbbb8d",
  "E17": "#b85f57",
  "E18": "#88534d",
  "E19": "#c45238",
  "E21": "#fde2c7",
  "E23": "#eccab1",
  "E25": "#d2a482",
  "E27": "#997663",
  "E29": "#884636",
  "E30": "#f7f0d6",
  "E31": "#f2e6ce",
  "E33": "#f3d2b1",
  "E34": "#f0caa6",
  "E35": "#e6c3a3",
  "E37": "#cc9159",
  "E39": "#c5743f",
  "E40": "#f2e8dc",
  "E41": "#fef1e1",
  "E42": "#f3ead9",
  "E43": "#e8dabd",
  "E44": "#d3c5b6",  // eyedropped from copic.jp
  "E47": "#927861",  // eyedropped from copic.jp
  "E49": "#634c3c",
  "E50": "#f4ebf0",
  "E51": "#feecd6",
  "E53": "#f7ebc9",  // eyedropped from copic.jp
  "E55": "#f6e5c1",  // eyedropped from copic.jp
  "E57": "#b18558",
  "E59": "#9a7f6c",
  "E70": "#efeae6",
  "E71": "#eadfdb",  // eyedropped from copic.jp
  "E74": "#ad9283",  // eyedropped from copic.jp
  "E77": "#7f604e",
  "E79": "#4a2c22",
  "E81": "#f0e6c2",
  "E84": "#ae9f80",
  "E87": "#6f604d",
  "E89": "#5a4939",
  "E93": "#fed2b9",
  "E95": "#fcbc7e",
  "E97": "#eda254",  // eyedropped from copic.jp
  "E99": "#b75b24",  // eyedropped from copic.jp

  // F (Fluorescent — current Copic letter-only line)
  "FB":  "#008bd2",  // sourced from sheet rule
  "FBG": "#6bcbeb",  // sourced from sheet rule
  "FG":  "#a2ca1c",  // sourced from sheet rule
  "FRV": "#f5a3c7",  // sourced from sheet rule
  "FV":  "#7f74b6",  // sourced from sheet rule
  "FY":  "#fff697",  // sourced from sheet rule
  "FYG": "#d8e39f",  // sourced from sheet rule
  "FYR": "#fecc99",  // sourced from sheet rule

  // G (Green)
  "G00": "#e3f2ed",
  "G000": "#eaf5ed",
  "G0000": "#f1f7f3",
  "G02": "#cfe8d3",
  "G03": "#b6da9c",
  "G05": "#69c07b",
  "G07": "#7bc576",
  "G09": "#7ac465",
  "G12": "#d2e8c4",
  "G14": "#97cf90",
  "G16": "#60c198",
  "G17": "#14b37d",
  "G19": "#2db98a",
  "G20": "#edf6db",
  "G21": "#c4e4cd",
  "G24": "#c3e0b4",
  "G28": "#119462",
  "G29": "#197c5d",
  "G40": "#e4f1df",
  "G43": "#d7e7a8",
  "G46": "#599f75",  // eyedropped from copic.jp (chose the brighter of two samples; matches cross-validated sources)
  "G82": "#ccdab9",
  "G85": "#9dc3aa",
  "G94": "#98a786",
  "G99": "#5f7e3a",

  // N (Neutral Grey)
  "N0": "#eceeed",  // single source (paigeedraw)
  "N1": "#e2e3e5",  // single source (paigeedraw)
  "N10": "#312f30",  // single source (paigeedraw)
  "N2": "#dadbdd",  // single source (paigeedraw)
  "N3": "#d1d2d4",  // single source (paigeedraw)
  "N4": "#bcbdc1",  // single source (paigeedraw)
  "N5": "#a8a9ad",  // single source (paigeedraw)
  "N6": "#949599",  // single source (paigeedraw)
  "N7": "#77787c",  // single source (paigeedraw)
  "N8": "#636466",  // single source (paigeedraw)
  "N9": "#4c4d4f",  // single source (paigeedraw)

  // R (Red)
  "R00": "#feeae1",
  "R000": "#fef0e7",
  "R0000": "#fef3ef",
  "R01": "#fde0d8",
  "R02": "#fdd3c7",
  "R05": "#f6917b",
  "R08": "#f26754",
  "R11": "#fde1d5",
  "R12": "#fcd3c1",
  "R14": "#f69d96",  // eyedropped from copic.jp (avg of two samples; was wrongly identical to R17 in sheet)
  "R17": "#f4846c",
  "R20": "#fcd7cf",
  "R21": "#fac1b6",
  "R22": "#f8b7b1",
  "R24": "#f27579",
  "R27": "#f15062",
  "R29": "#ed174b",
  "R30": "#fce3df",
  "R32": "#fac1ba",
  "R35": "#f27185",
  "R37": "#e86c74",
  "R39": "#cb487a",
  "R43": "#ee848e",
  "R46": "#e04d69",
  "R56": "#d27c95",
  "R59": "#b74f70",
  "R81": "#f1c8d6",
  "R83": "#f19cb9",
  "R85": "#d36a93",
  "R89": "#7d2b42",

  // RV (Red-Violet)
  "RV00": "#f1daea",
  "RV000": "#f4e2ee",
  "RV0000": "#f2eaf5",
  "RV02": "#fad5e6",
  "RV04": "#f6a3bf",
  "RV06": "#f386af",
  "RV09": "#e26eaa",  // sourced from sheet rule
  "RV10": "#fdecf4",
  "RV11": "#fbd6dd",
  "RV13": "#f9c9d7",
  "RV14": "#f495b7",
  "RV17": "#db7eb3",
  "RV19": "#d268aa",
  "RV21": "#fde8e7",
  "RV23": "#f8bac9",
  "RV25": "#f493be",
  "RV29": "#ef4880",
  "RV32": "#fad3ce",
  "RV34": "#f9afae",
  "RV42": "#f8bbb6",
  "RV52": "#f9cade",
  "RV55": "#e9a5ca",
  "RV63": "#d09dae",
  "RV66": "#b86a84",
  "RV69": "#8b576e",
  "RV91": "#eddaeb",  // sourced from sheet rule
  "RV93": "#ebbdd1",  // sourced from sheet rule
  "RV95": "#b684a1",
  "RV99": "#5a4858",

  // T (Toner Grey)
  "T0": "#eceeed",  // single source (paigeedraw)
  "T1": "#eaeae8",  // single source (paigeedraw)
  "T10": "#322e2d",  // single source (paigeedraw)
  "T2": "#e0e0de",  // single source (paigeedraw)
  "T3": "#d1d2cc",  // single source (paigeedraw)
  "T4": "#bcbbb9",  // single source (paigeedraw)
  "T5": "#a8a7a3",  // single source (paigeedraw)
  "T6": "#949590",  // single source (paigeedraw)
  "T7": "#777674",  // single source (paigeedraw)
  "T8": "#63645f",  // single source (paigeedraw)
  "T9": "#4c4b49",  // single source (paigeedraw)

  // V (Violet)
  "V000": "#e9e5f3",
  "V0000": "#f0edf6",
  "V01": "#e4c1d9",
  "V04": "#e6aace",
  "V05": "#e2a6ca",
  "V06": "#ce95c2",
  "V09": "#8754a1",
  "V12": "#eed7e9",
  "V15": "#d3a6cd",
  "V17": "#a092c7",
  "V20": "#e2e0ed",
  "V22": "#b2b1d0",
  "V25": "#857fad",
  "V28": "#6b668e",
  "V91": "#e8c4d0",
  "V93": "#e5c1db",
  "V95": "#b77ca8",
  "V99": "#524358",

  // W (Warm Grey)
  "W0": "#ecece4",  // single source (paigeedraw)
  "W00": "#f3f3eb",  // single source (paigeedraw)
  "W1": "#e7e7df",  // single source (paigeedraw)
  "W10": "#302f2b",  // single source (paigeedraw)
  "W2": "#ddddd5",  // single source (paigeedraw)
  "W3": "#d2d2ca",  // single source (paigeedraw)
  "W4": "#bcbdb7",  // single source (paigeedraw)
  "W5": "#a8a9a4",  // single source (paigeedraw)
  "W6": "#94958f",  // single source (paigeedraw)
  "W7": "#777873",  // single source (paigeedraw)
  "W8": "#63645f",  // single source (paigeedraw)
  "W9": "#4c4d48",  // single source (paigeedraw)

  // Y (Yellow)
  "Y00": "#fefddf",
  "Y000": "#fffce9",
  "Y0000": "#fefef4",
  "Y02": "#f6f396",
  "Y04": "#ede556",
  "Y06": "#fef56c",
  "Y08": "#fef200",
  "Y11": "#fffbcc",
  "Y13": "#fbf7ae",
  "Y15": "#fee96c",
  "Y17": "#ffe455",
  "Y18": "#feed55",
  "Y19": "#ffe93e",
  "Y21": "#ffeec2",
  "Y23": "#fbe3b3",
  "Y26": "#f0dd67",
  "Y28": "#caa869",
  "Y32": "#f9dec0",
  "Y35": "#ffd879",
  "Y38": "#ffd274",

  // YG (Yellow-Green)
  "YG00": "#e6e69e",
  "YG0000": "#f2f7e0",
  "YG01": "#e2ebb2",
  "YG03": "#deeaaa",
  "YG05": "#d6e592",
  "YG06": "#c4df92",
  "YG07": "#a5cf4f",
  "YG09": "#82c566",
  "YG11": "#e5f0d0",
  "YG13": "#dce8a0",  // sourced from sheet rule (overrides cross-validated source)
  "YG17": "#72c156",
  "YG21": "#f7f6be",
  "YG23": "#e6eb8f",
  "YG25": "#d0e17b",
  "YG41": "#d5ebd4",
  "YG45": "#b4dcb7",
  "YG61": "#d6e9d6",
  "YG63": "#a0caa2",
  "YG67": "#81bf8c",
  "YG91": "#dad7ae",
  "YG93": "#d2d29c",
  "YG95": "#cbc65e",
  "YG97": "#958f03",
  "YG99": "#4e6a15",

  // YR (Yellow-Red)
  "YR00": "#fed6bd",
  "YR000": "#feecd8",
  "YR0000": "#fff3e5",
  "YR01": "#fedac2",
  "YR02": "#fcdcc5",
  "YR04": "#fec369",
  "YR07": "#f26f39",
  "YR09": "#f15524",
  "YR12": "#ffe2a6",
  "YR14": "#fec84e",
  "YR15": "#fbb884",
  "YR16": "#feb729",
  "YR18": "#f26b3c",
  "YR20": "#ffe1bf",
  "YR21": "#f5ddb1",
  "YR23": "#eccf8b",
  "YR24": "#f0cf64",
  "YR27": "#ba5539",  // eyedropped from copic.jp
  "YR30": "#fef2da",
  "YR31": "#ffdea8",
  "YR61": "#fddac4",
  "YR65": "#faae60",
  "YR68": "#f37022",
  "YR82": "#fdc68d"
};

// ---- helpers ----------------------------------------------------------------

function normalizeCode_(raw) {
  // Uppercase, strip hyphens; "C-10" -> "C10"
  return String(raw).toUpperCase().replace(/-/g, '').trim();
}

function relativeLuminance_(hex) {
  const h = hex.replace('#','');
  const r = parseInt(h.slice(0,2),16) / 255;
  const g = parseInt(h.slice(2,4),16) / 255;
  const b = parseInt(h.slice(4,6),16) / 255;
  const lin = (c) => c <= 0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4);
  return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b);
}

// hex -> [h, s, l] all in 0..1
function hexToHsl_(hex) {
  const h = hex.replace('#','');
  const r = parseInt(h.slice(0,2),16) / 255;
  const g = parseInt(h.slice(2,4),16) / 255;
  const b = parseInt(h.slice(4,6),16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hh = 0, ss = 0, ll = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    ss = ll > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r)      hh = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) hh = (b - r) / d + 2;
    else                hh = (r - g) / d + 4;
    hh /= 6;
  }
  return [hh, ss, ll];
}

function hslToHex_(h, s, l) {
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1/3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1/3);
  }
  const toHex = (x) => {
    const v = Math.round(x * 255).toString(16);
    return v.length === 1 ? '0' + v : v;
  };
  return '#' + toHex(r) + toHex(g) + toHex(b);
}

// Tonal text colour — same hue family as bg, opposite lightness extreme.
//
// Direction (lighten vs darken) is decided by WCAG relative luminance:
//   bg_lum <= 0.20 -> lighten to HSL L = 0.85
//   bg_lum >  0.20 -> darken
//
// Magnitude when darkening uses a base shift of -0.40 plus a saturation-
// weighted boost for very light bgs. Without the boost, pastel yellows and
// pale earths (e.g. Y00, E30) end up with text that's still pale tint on
// pale tint — no contrast. The boost scales with both how light the bg is
// (above L=0.75) and how saturated it is.
//
//   extraShift = max(0, l - 0.75) * s * 1.5
//   newL       = max(0.15, l - 0.40 - extraShift)
//
// Below L=0.75 the formula is identical to a flat -0.40 shift. Above L=0.75
// a saturated near-white can shift by up to ~0.70.
function tonalText_(bgHex) {
  const [h, s, l] = hexToHsl_(bgHex);
  const bgLum = relativeLuminance_(bgHex);
  if (bgLum <= 0.20) return hslToHex_(h, s, 0.85);
  const extraShift = Math.max(0, l - 0.75) * s * 1.5;
  const newL = Math.max(0.15, l - 0.40 - extraShift);
  return hslToHex_(h, s, newL);
}

function textColorFor_(code, hex) {
  if (TEXT_OVERRIDE[code]) return TEXT_OVERRIDE[code];
  return tonalText_(hex);
}

// Hardcoded set of marker codes that should have white text in the binary rule.
// Everything else gets black. Curated case-by-case rather than derived
// from a formula — there's no clean luminance threshold that produces this set.
const WHITE_SET = new Set([
  // BV
  'BV08','BV17','BV25','BV29','BV34',
  // V
  'V09','V25','V28','V99',
  // RV
  'RV66','RV69','RV95','RV99',
  // R
  'R29','R39','R46','R56','R59','R85','R89',
  // BG
  'BG09','BG49','BG57','BG75','BG78','BG99',
  // B
  'B18','B28','B29','B37','B39','B66','B69','B79','B97','B99',
  // C, N, T, W (greys 6-10)
  'C6','C7','C8','C9','C10',
  'N6','N7','N8','N9','N10',
  'T6','T7','T8','T9','T10',
  'W6','W7','W8','W9','W10',
  // Achromatic
  '100','110',
  // E
  'E18','E27','E29','E47','E49','E59','E77','E79','E87','E89',
  // G
  'G28','G29','G46','G99',
  // YG
  'YG99',
  // YR
  'YR27',
]);

// Alternative text colour: classic binary black/white. Uses the hardcoded
// WHITE_SET above. TEXT_OVERRIDE still takes precedence.
function binaryTextFor_(code, hex) {
  if (TEXT_OVERRIDE[code]) return TEXT_OVERRIDE[code];
  return WHITE_SET.has(code) ? '#ffffff' : '#000000';
}

// Pre-compute existing rule ranges as plain numeric tuples so overlap checks
// don't hit the Sheets service inside the hot loop.
function buildCoverageIndex_(rules, sheetId) {
  const tuples = [];
  rules.forEach(rule => {
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() !== sheetId) return;
      tuples.push([rng.getRow(), rng.getLastRow(), rng.getColumn(), rng.getLastColumn()]);
    });
  });
  return tuples;
}

function isCovered_(coverage, row, col) {
  for (let i = 0; i < coverage.length; i++) {
    const t = coverage[i];
    if (row >= t[0] && row <= t[1] && col >= t[2] && col <= t[3]) return true;
  }
  return false;
}

function colNumberToA1_(col) {
  let s = '';
  while (col > 0) {
    const r = (col - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    col = Math.floor((col - 1) / 26);
  }
  return s;
}

// ---- main -------------------------------------------------------------------

function dryRun() { run_(true);  }
function apply()  { run_(false); }

function run_(isDry) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + SHEET_NAME + '" not found');

  const data = sheet.getDataRange().getValues();
  const existing = sheet.getConditionalFormatRules();
  const sheetId = sheet.getSheetId();
  const coverage = buildCoverageIndex_(existing, sheetId);

  const todo = [];
  const skipped = [];
  const unknown = [];

  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      const raw = String(row[c] || '').trim();
      if (!CODE_RE.test(raw)) continue;
      const codeRow = r + 1;
      const codeCol = c + 1;
      const checkboxCol = codeCol + CHECKBOX_COL_OFFSET;
      if (checkboxCol < 1) continue;
      const code = normalizeCode_(raw);
      const codeA1 = colNumberToA1_(codeCol) + codeRow;
      if (isCovered_(coverage, codeRow, codeCol)) {
        skipped.push({ code, raw, a1: codeA1 });
        continue;
      }
      const hex = COPIC_HEX[code];
      if (!hex) { unknown.push(raw + ' @ ' + codeA1); continue; }
      const text = textColorFor_(code, hex);
      const checkboxA1 = colNumberToA1_(checkboxCol) + codeRow;
      const formula = '=$' + checkboxA1.replace(/(\d+)/, '$$$1');
      todo.push({ code, raw, codeRow, checkboxCol, formula, fill: hex, text, a1: codeA1 });
    }
  }

  Logger.log('To add:           ' + todo.length);
  Logger.log('Already covered:  ' + skipped.length);
  Logger.log('Unknown codes:    ' + unknown.length);
  if (unknown.length) Logger.log('Unknown list: ' + unknown.join(', '));

  if (isDry) {
    // Sorted, deduped, comma-separated list of marker codes already covered by an existing rule.
    const coveredCodes = Array.from(new Set(skipped.map(s => s.code))).sort();
    Logger.log('=== COVERED CODES (copy the line below) ===');
    Logger.log(coveredCodes.join(','));
    Logger.log('=== end ===');

    // Collect every proposed rule into one buffer and emit as a single log entry,
    // so Cloud Logging doesn't truncate or summarise the per-rule list.
    const buffer = todo.map(t =>
      t.raw + ' ' + t.a1 + '  fill=' + t.fill + '  text=' + t.text + '  formula=' + t.formula
    ).join('\n');
    Logger.log('=== ALL PROPOSED RULES (' + todo.length + ') ===\n' + buffer + '\n=== end ===');
    Logger.log('(dry run — no changes made)');
    return;
  }

  const updated = existing.slice();
  todo.forEach(t => {
    const pairRange = sheet.getRange(t.codeRow, t.checkboxCol, 1, 2);
    const rule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(t.formula)
      .setBackground(t.fill)
      .setFontColor(t.text)
      .setRanges([pairRange])
      .build();
    updated.push(rule);
  });
  sheet.setConditionalFormatRules(updated);
  Logger.log('Applied ' + todo.length + ' new rules');
}

// ---- dump rule colours ------------------------------------------------------
//
// dumpRuleColors() walks every marker code cell in the sheet, looks up the
// background colour of the conditional formatting rule covering that cell, and
// logs a sorted list of  "CODE": "#hex",  lines. Use this to refresh the
// COPIC_HEX entries that are currently stored as magenta placeholders.

function dumpRuleColors() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + SHEET_NAME + '" not found');

  const data = sheet.getDataRange().getValues();
  const existing = sheet.getConditionalFormatRules();
  const sheetId = sheet.getSheetId();

  const ruleColorByCell = {};
  existing.forEach(rule => {
    const cond = rule.getBooleanCondition();
    if (!cond) return;
    let bg = '';
    try { bg = cond.getBackground() || ''; } catch (e) {}
    if (!bg) return;
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() !== sheetId) return;
      for (let rr = rng.getRow(); rr <= rng.getLastRow(); rr++) {
        for (let cc = rng.getColumn(); cc <= rng.getLastColumn(); cc++) {
          ruleColorByCell[rr + ',' + cc] = bg;
        }
      }
    });
  });

  const codeToHex = {};
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      const raw = String(row[c] || '').trim();
      if (!CODE_RE.test(raw)) continue;
      const code = normalizeCode_(raw);
      const hex = ruleColorByCell[(r + 1) + ',' + (c + 1)];
      if (hex && !codeToHex[code]) codeToHex[code] = hex.toLowerCase();
    }
  }

  const sorted = Object.keys(codeToHex).sort();
  const lines = sorted.map(code => '  "' + code + '": "' + codeToHex[code] + '",').join('\n');
  Logger.log('=== HEX VALUES FROM EXISTING RULES (' + sorted.length + ' codes) ===\n' + lines + '\n=== end ===');
}

// Like ruleBackgroundHex_, but for the font colour. Tries the older
// getFontColor() string API first, then falls back to getFontColorObject().
function ruleFontHex_(cond) {
  if (!cond) return '';
  try {
    const s = cond.getFontColor();
    if (s) return String(s).toLowerCase();
  } catch (e) {}
  try {
    const obj = cond.getFontColorObject();
    if (obj) {
      const rgb = obj.asRgbColor();
      if (rgb) return rgb.asHexString().toLowerCase();
    }
  } catch (e) {}
  return '';
}

// dumpRuleStyles() walks every marker code cell and prints CSV-style lines of
// "code,bg,fg" for the rule that covers it. Use this to capture the existing
// background+font pairing across the sheet so we can analyse the lightness
// offset that has been applied manually.

function dumpRuleStyles() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + SHEET_NAME + '" not found');

  const data = sheet.getDataRange().getValues();
  const existing = sheet.getConditionalFormatRules();
  const sheetId = sheet.getSheetId();

  // For each cell, capture (bg, fg) from the FIRST rule covering it that has a bg.
  const cellStyle = {}; // "row,col" -> {bg, fg}
  existing.forEach(rule => {
    const cond = rule.getBooleanCondition();
    if (!cond) return;
    const bg = ruleBackgroundHex_(cond);
    if (!bg) return;
    const fg = ruleFontHex_(cond);
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() !== sheetId) return;
      for (let rr = rng.getRow(); rr <= rng.getLastRow(); rr++) {
        for (let cc = rng.getColumn(); cc <= rng.getLastColumn(); cc++) {
          const k = rr + ',' + cc;
          if (!cellStyle[k]) cellStyle[k] = { bg, fg };
        }
      }
    });
  });

  const codeStyle = {};
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === null || row[c] === undefined || row[c] === '') continue;
      const raw = String(row[c]).trim();
      if (!CODE_RE.test(raw)) continue;
      const code = normalizeCode_(raw);
      const s = cellStyle[(r + 1) + ',' + (c + 1)];
      if (s && !codeStyle[code]) codeStyle[code] = s;
    }
  }

  const sorted = Object.keys(codeStyle).sort();
  const lines = sorted.map(code => code + ',' + codeStyle[code].bg + ',' + (codeStyle[code].fg || '(none)'));
  Logger.log('=== CODE,BG,FG (' + sorted.length + ' codes) ===\n' + lines.join('\n') + '\n=== end ===');
}

// ---- sync (push) ------------------------------------------------------------
//
// syncRules() walks every marker code cell, looks up the existing CF rule that
// covers it, and rebuilds the rule with the COPIC_HEX value if the current rule
// background differs. Text colour is recomputed (TEXT_OVERRIDE then luminance).
// Formula and ranges are preserved via rule.copy(). syncRulesDryRun() does the
// same scan but writes nothing.

function syncRules()             { syncRules_(false, textColorFor_); }
function syncRulesDryRun()       { syncRules_(true,  textColorFor_); }
function syncRulesBinary()       { syncRules_(false, binaryTextFor_); }
function syncRulesBinaryDryRun() { syncRules_(true,  binaryTextFor_); }

// Robust hex extraction: try getBackground(); if empty, fall back to
// getBackgroundObject() which exposes the newer Color object API.
function ruleBackgroundHex_(cond) {
  if (!cond) return '';
  try {
    const s = cond.getBackground();
    if (s) return String(s).toLowerCase();
  } catch (e) {}
  try {
    const obj = cond.getBackgroundObject();
    if (obj) {
      const rgb = obj.asRgbColor();
      if (rgb) return rgb.asHexString().toLowerCase();
    }
  } catch (e) {}
  return '';
}

function syncRules_(isDry, textFn) {
  textFn = textFn || textColorFor_;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + SHEET_NAME + '" not found');

  const data = sheet.getDataRange().getValues();
  const existing = sheet.getConditionalFormatRules();
  const sheetId = sheet.getSheetId();

  // Pre-compute each rule's bg hex and its sheet ranges as plain numeric tuples.
  const ruleInfo = existing.map((rule, idx) => {
    const cond = rule.getBooleanCondition();
    const bg = ruleBackgroundHex_(cond);
    const ranges = [];
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() === sheetId) {
        ranges.push([rng.getRow(), rng.getLastRow(), rng.getColumn(), rng.getLastColumn()]);
      }
    });
    return { idx, bg, ranges };
  });

  // For a given cell, return the FIRST rule that has a non-empty background
  // and covers it. Skipping empty-bg rules avoids picking up stragglers like
  // font-only or strikethrough rules that happen to overlap.
  function findRuleForCell(row, col) {
    for (let i = 0; i < ruleInfo.length; i++) {
      const ri = ruleInfo[i];
      if (!ri.bg) continue;
      for (let j = 0; j < ri.ranges.length; j++) {
        const t = ri.ranges[j];
        if (row >= t[0] && row <= t[1] && col >= t[2] && col <= t[3]) return ri;
      }
    }
    return null;
  }

  // Find rules whose background OR font colour differs from what we'd compute now.
  const updates = []; // {ruleIdx, code, oldBg, newBg, oldFg, newFg}
  const seenIdx = new Set();
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      // Note: handle the falsy 0 case (achromatic marker "0" comes back as number 0).
      if (row[c] === null || row[c] === undefined || row[c] === '') continue;
      const raw = String(row[c]).trim();
      if (!CODE_RE.test(raw)) continue;
      const code = normalizeCode_(raw);
      const newBg = COPIC_HEX[code];
      if (!newBg) continue;
      const ri = findRuleForCell(r + 1, c + 1);
      if (!ri) continue;
      if (seenIdx.has(ri.idx)) continue; // one rule may cover multiple cells; update once
      const cond = existing[ri.idx].getBooleanCondition();
      const oldFg = ruleFontHex_(cond);
      const newFg = textFn(code, newBg).toLowerCase();
      const bgChanged = ri.bg !== newBg.toLowerCase();
      const fgChanged = oldFg !== newFg;
      // Bold enforcement: codes in BOLD_WHEN_TICKED must have bold set on
      // their rule. We only trigger an update if we need to ADD bold; we
      // never strip bold from rules that have it for other reasons.
      let oldBold = false;
      try { oldBold = !!cond.getBold(); } catch (e) {}
      const needsBold = BOLD_WHEN_TICKED.has(code) && !oldBold;
      if (!bgChanged && !fgChanged && !needsBold) continue;
      updates.push({ ruleIdx: ri.idx, code, oldBg: ri.bg, newBg: newBg.toLowerCase(), oldFg, newFg, needsBold });
      seenIdx.add(ri.idx);
    }
  }

  Logger.log('Rules to sync: ' + updates.length);
  updates.forEach(u =>
    Logger.log('  ' + u.code +
               '  bg ' + (u.oldBg || '(none)') + ' -> ' + u.newBg +
               '  fg ' + (u.oldFg || '(none)') + ' -> ' + u.newFg)
  );

  if (isDry) {
    Logger.log('(dry run — no changes made)');
    return;
  }
  if (!updates.length) {
    Logger.log('Nothing to sync.');
    return;
  }

  // Rebuild the affected rules using rule.copy() to preserve formula, ranges,
  // and any other settings (including bold for rules that already had it).
  const newRules = existing.slice();
  updates.forEach(u => {
    const builder = existing[u.ruleIdx].copy()
      .setBackground(u.newBg)
      .setFontColor(u.newFg);
    if (BOLD_WHEN_TICKED.has(u.code)) builder.setBold(true);
    newRules[u.ruleIdx] = builder.build();
  });
  sheet.setConditionalFormatRules(newRules);
  Logger.log('Synced ' + updates.length + ' rules.');
}

// ---- debug helper ----------------------------------------------------------
//
// inspectCell() lists every CF rule that covers a specific cell, with each
// rule's index, background hex, font colour and formula. Edit DEBUG_CELL below
// then run the function. Useful when syncRules reports something unexpected.

const DEBUG_CELL = 'AC4'; // change to whichever cell you want to investigate

function inspectCell() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  const target = sheet.getRange(DEBUG_CELL);
  const tRow = target.getRow();
  const tCol = target.getColumn();
  const sheetId = sheet.getSheetId();
  const rules = sheet.getConditionalFormatRules();
  const matches = [];
  rules.forEach((rule, idx) => {
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() !== sheetId) return;
      if (tRow < rng.getRow() || tRow > rng.getLastRow()) return;
      if (tCol < rng.getColumn() || tCol > rng.getLastColumn()) return;
      const cond = rule.getBooleanCondition();
      const bg = ruleBackgroundHex_(cond);
      let fg = '';
      try { fg = (cond && cond.getFontColor()) || ''; } catch (e) {}
      let formula = '';
      try { formula = cond ? (cond.getCriteriaValues() || []).join(' | ') : ''; } catch (e) {}
      matches.push('  rule#' + idx + '  range=' + rng.getA1Notation() +
                   '  bg=' + (bg || '(none)') +
                   '  fg=' + (fg || '(none)') +
                   '  formula=' + formula);
    });
  });
  Logger.log('Cell ' + DEBUG_CELL + ' is covered by ' + matches.length + ' rule(s):');
  matches.forEach(m => Logger.log(m));
}

// ---- borders ----------------------------------------------------------------
//
// applyBorders() draws a thin, marker-coloured frame around every (checkbox + code)
// cell pair. Source of truth for the colour, in order:
//   1. BORDER_OVERRIDE[code] if set (e.g. "0" -> black so the blender's white
//      fill still gets a visible frame).
//   2. Existing CF rule's background colour for that cell.
//   3. COPIC_HEX[code] as a final fallback.
// The vertical divider between the two cells of each pair is removed so the frame
// reads as a single outlined unit.

const BORDER_STYLE = SpreadsheetApp.BorderStyle.SOLID; // thin

function applyBorders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + SHEET_NAME + '" not found');

  const data = sheet.getDataRange().getValues();
  const existing = sheet.getConditionalFormatRules();
  const sheetId = sheet.getSheetId();

  // Map of "row,col" -> hex for cells covered by a CF rule with a background.
  const ruleColorByCell = {};
  existing.forEach(rule => {
    const cond = rule.getBooleanCondition();
    if (!cond) return;
    let bg = '';
    try { bg = cond.getBackground() || ''; } catch (e) {}
    if (!bg) return;
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() !== sheetId) return;
      for (let rr = rng.getRow(); rr <= rng.getLastRow(); rr++) {
        for (let cc = rng.getColumn(); cc <= rng.getLastColumn(); cc++) {
          ruleColorByCell[rr + ',' + cc] = bg;
        }
      }
    });
  });

  let count = 0;
  const skipped = [];

  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      const raw = String(row[c] || '').trim();
      if (!CODE_RE.test(raw)) continue;
      const codeRow = r + 1;
      const codeCol = c + 1;
      const checkboxCol = codeCol + CHECKBOX_COL_OFFSET;
      if (checkboxCol < 1) continue;
      const code = normalizeCode_(raw);
      // Override first, then existing CF rule fill, then COPIC_HEX as fallback
      const hex = BORDER_OVERRIDE[code] || ruleColorByCell[codeRow + ',' + codeCol] || COPIC_HEX[code];
      if (!hex) {
        skipped.push(raw + ' @ ' + colNumberToA1_(codeCol) + codeRow);
        continue;
      }
      const pairRange = sheet.getRange(codeRow, checkboxCol, 1, 2);
      // top, left, bottom, right = true (frame); vertical = false (no internal divider); horizontal = null (n/a, 1 row)
      pairRange.setBorder(true, true, true, true, false, null, hex, BORDER_STYLE);
      count++;
    }
  }

  Logger.log('Applied borders to ' + count + ' marker pairs');
  if (skipped.length) Logger.log('Skipped (no hex available): ' + skipped.join(', '));
}

// ---- unticked (resting) text colour -----------------------------------------
//
// applyUntickedTextColors() sets each marker code cell's underlying font
// colour so the code is readable when the checkbox is unticked. (Unticked =
// no CF rule firing, so the cell shows its natural white bg.)
//
// Designed for the TONAL look — the function always computes the tonal
// ticked-fg from the bg via tonalText_(), independent of whether your CF
// rules are currently in tonal or binary mode.
//
// Per-cell decision:
//   1. If the code is in UNTICKED_OVERRIDE (e.g. "0"), use that exact hex.
//   2. Else if the tonal ticked-fg is dark enough on white, use it.
//   3. Otherwise use the marker's bg colour as the cell font.

const UNTICKED_DARK_THRESHOLD = 0.35;  // tonal-fg considered dark enough if lum <= this

function applyUntickedTextColors() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + SHEET_NAME + '" not found');

  const data = sheet.getDataRange().getValues();
  const existing = sheet.getConditionalFormatRules();
  const sheetId = sheet.getSheetId();

  // Capture each cell's bg from the first CF rule covering it. Manual
  // overrides in the sheet win over COPIC_HEX, mirroring applyBorders.
  const cellBg = {};
  existing.forEach(rule => {
    const cond = rule.getBooleanCondition();
    if (!cond) return;
    const bg = ruleBackgroundHex_(cond);
    if (!bg) return;
    rule.getRanges().forEach(rng => {
      if (rng.getSheet().getSheetId() !== sheetId) return;
      for (let rr = rng.getRow(); rr <= rng.getLastRow(); rr++) {
        for (let cc = rng.getColumn(); cc <= rng.getLastColumn(); cc++) {
          const k = rr + ',' + cc;
          if (!cellBg[k]) cellBg[k] = bg;
        }
      }
    });
  });

  // Group cells by chosen font hex so we can batch via getRangeList per colour.
  const byColor = {};
  let usedFg = 0, usedBg = 0, usedOverride = 0;
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === null || row[c] === undefined || row[c] === '') continue;
      const raw = String(row[c]).trim();
      if (!CODE_RE.test(raw)) continue;
      const code = normalizeCode_(raw);
      const codeRow = r + 1;
      const codeCol = c + 1;
      const bg = cellBg[codeRow + ',' + codeCol] || COPIC_HEX[code];
      if (!bg) continue;

      let chosen;
      if (UNTICKED_OVERRIDE[code]) {
        chosen = UNTICKED_OVERRIDE[code];
        usedOverride++;
      } else {
        // Always compute the tonal ticked-fg from bg, independent of which
        // mode (tonal or binary) the CF rules are currently in.
        const tonalFg = tonalText_(bg);
        if (relativeLuminance_(tonalFg) <= UNTICKED_DARK_THRESHOLD) {
          chosen = tonalFg;
          usedFg++;
        } else {
          chosen = bg;
          usedBg++;
        }
      }

      const a1 = colNumberToA1_(codeCol) + codeRow;
      if (!byColor[chosen]) byColor[chosen] = [];
      byColor[chosen].push(a1);
    }
  }

  Object.keys(byColor).forEach(hex => {
    sheet.getRangeList(byColor[hex]).setFontColor(hex);
  });

  Logger.log('Applied unticked-state font colour to ' + (usedFg + usedBg + usedOverride) + ' code cells.');
  Logger.log('  Using tonal ticked-fg: ' + usedFg);
  Logger.log('  Using marker bg:       ' + usedBg);
  Logger.log('  Using override:        ' + usedOverride);
}

// ---- range tab generation ---------------------------------------------------
//
// createCiaoTab() and createClassicTab() create new tabs named "Ciao" and
// "Classic" right after Sketch, populated as compacted subsets of Sketch:
//   - Markers not in the target Copic range are dropped.
//   - Sketch's series-per-column layout is preserved (each family + first-digit
//     of the marker number lives in a single column, e.g. all G1x in one
//     column, all G2x in the next).
//   - Compacting is applied both vertically (within a column, surviving markers
//     shift up to fill gaps) and horizontally (a column with no surviving
//     markers is dropped, shifting the rest left). One blank column is
//     preserved between families.
//   - Family headers in row 2, merged across the family's target columns.
//   - CF rules use the same TONAL text logic as Sketch.
//   - Coloured borders and unticked-state text colours applied to match.
//
// Re-running deletes and rebuilds the target tab; manual edits are lost.

const CIAO_CODES = new Set([
  '0','100','B00','B000','B02','B05','B12','B18','B23','B24','B28','B29',
  'B32','B39','B45','B60','B63','B93','B95','B97','B99',
  'BG000','BG01','BG05','BG09','BG10','BG13','BG15','BG23','BG34','BG49',
  'BG72','BG93','BG96',
  'BV00','BV000','BV02','BV04','BV08','BV13','BV17','BV23','BV25','BV29','BV31',
  'C0','C1','C2','C3','C5','C7',
  'E00','E000','E02','E04','E08','E11','E15','E18','E21','E25','E29','E31',
  'E33','E35','E37','E40','E41','E43','E47','E49','E50','E51','E53','E57','E59',
  'E71','E77','E79','E93','E95',
  'G00','G000','G02','G05','G07','G14','G17','G21','G28','G29','G82','G85','G94','G99',
  'R00','R000','R02','R05','R11','R14','R17','R20','R22','R27','R29','R32',
  'R35','R37','R46','R59','R81','R85',
  'RV000','RV02','RV04','RV06','RV10','RV13','RV14','RV21','RV23','RV29',
  'RV34','RV42','RV69','RV95',
  'V000','V01','V04','V05','V06','V12','V15','V17','V91','V95',
  'W0','W1','W2','W3','W5','W7',
  'Y00','Y000','Y02','Y06','Y08','Y11','Y15','Y17','Y21','Y28','Y35','Y38',
  'YG00','YG03','YG06','YG09','YG11','YG17','YG23','YG41','YG63','YG67','YG91','YG95',
  'YR00','YR000','YR02','YR04','YR07','YR15','YR16','YR20','YR23','YR31','YR61','YR68'
]);

const CLASSIC_CODES = new Set([
  '0','100','110',
  'B00','B01','B02','B04','B05','B06','B12','B14','B16','B18','B21','B23',
  'B24','B26','B29','B32','B34','B37','B39','B41','B45',
  'BG02','BG05','BG09','BG10','BG11','BG13','BG15','BG18','BG32','BG34','BG45','BG49','BG99',
  'BV00','BV04','BV08','BV23','BV31',
  'C0','C1','C10','C2','C3','C4','C5','C6','C7','C8','C9',
  'E00','E02','E04','E07','E09','E11','E13','E15','E19','E21','E25','E27',
  'E29','E31','E33','E34','E35','E37','E39','E40','E41','E43','E44','E49',
  'E51','E53','E55','E57','E59','E77',
  'G00','G02','G05','G07','G09','G12','G14','G16','G17','G19','G20','G21',
  'G24','G28','G29','G40','G82','G85','G99',
  'N0','N1','N10','N2','N3','N4','N5','N6','N7','N8','N9',
  'R00','R02','R05','R08','R11','R17','R20','R24','R27','R29','R32','R35','R37','R39','R59',
  'RV02','RV04','RV06','RV09','RV10','RV11','RV13','RV14','RV17','RV19','RV21',
  'RV25','RV29','RV32','RV34',
  'T0','T1','T10','T2','T3','T4','T5','T6','T7','T8','T9',
  'V04','V06','V12','V15','V17',
  'W0','W1','W10','W2','W3','W4','W5','W6','W7','W8','W9',
  'Y00','Y02','Y06','Y08','Y11','Y13','Y15','Y17','Y19','Y21','Y23','Y26','Y38',
  'YG01','YG03','YG05','YG07','YG09','YG11','YG13','YG17','YG21','YG23','YG25',
  'YG41','YG45','YG63','YG67','YG91','YG95','YG97','YG99',
  'YR00','YR02','YR04','YR07','YR09','YR14','YR16','YR18','YR21','YR23','YR24'
]);

function createCiaoTab() {
  // Ciao: each colour family in one column except Earth (two). Override map
  // wins over any maxMarkersPerCol calculation.
  createRangeTab_('Ciao', CIAO_CODES, {
    consolidateFamilies: true,
    defaultColsPerFamily: 1,
    familyColOverrides: { 'E': 2 }
  });
}

function createClassicTab() {
  // Classic: minimise columns by consolidating, capped at 20 markers per
  // column (so families with >20 markers split across multiple columns,
  // respecting the no-series-split rule). With current Classic data, B (21)
  // and E (30) end up at 2 columns; everything else at 1.
  createRangeTab_('Classic', CLASSIC_CODES, {
    consolidateFamilies: true,
    maxMarkersPerCol: 20
  });
}

// Copic codes have three semantic parts:
//   family   — letters at the start (B, BV, YG, …; "" for achromatic 0/100/110)
//   ink      — first digit after the family for coloured markers (0–9). Greys
//              (C/N/T/W) don't have an ink number; the digits are all dilution.
//   dilution — remaining digits, ranges 9 (undiluted) → 1, 0, 00, 000, 0000
//              (each extra zero = more diluted).
//
// Sort order: ink ASC, dilution DESC. Greys collapse into a single
// "no-ink" series sorted by dilution alone.

const GREY_FAMILY_PREFIXES = new Set(['C', 'N', 'T', 'W']);
function isGreyFamily_(prefix) { return GREY_FAMILY_PREFIXES.has(prefix); }

function getCodePrefix_(code) {
  const m = code.match(/^([A-Z]+)/);
  return m ? m[1] : '';
}

// Series key used for grouping. Greys get just the family; coloured markers
// get family + ink digit. Achromatic / other oddballs return ''.
function getCodeSeries_(code) {
  const m = code.match(/^([A-Z]+)(\d+)$/);
  if (!m) return '';
  const family = m[1];
  if (isGreyFamily_(family)) return family;
  return family + m[2][0];
}

// Returns the dilution part of a code as a string. For greys/achromatic it's
// the entire digit run; for coloured codes it's everything after the ink digit.
function getCodeDilution_(code) {
  const m = code.match(/^([A-Z]+)(\d+)$/);
  if (!m) {
    const digitsOnly = code.match(/^(\d+)$/);
    return digitsOnly ? digitsOnly[1] : '';
  }
  const family = m[1];
  const digits = m[2];
  return isGreyFamily_(family) ? digits : digits.slice(1);
}

// Sort key for dilution strings, designed for DESC ordering.
//   "9" → 9, "1" → 1, "10" → 10 (C-10 case)
//   "0" → 0, "00" → -1, "000" → -2, "0000" → -3
// Larger key = appears first in DESC sort.
function dilutionSortKey_(dilStr) {
  if (/^0+$/.test(dilStr)) return -(dilStr.length - 1);
  return parseInt(dilStr, 10);
}

// Group markers by series and sort:
//   - series themselves: ASC by ink number
//   - markers within each series: DESC by dilution
function groupBySeriesOrdered_(markers) {
  const groups = new Map();
  markers.forEach(m => {
    const series = getCodeSeries_(normalizeCode_(m.code));
    if (!groups.has(series)) groups.set(series, { series, markers: [] });
    groups.get(series).markers.push(m);
  });
  const sorted = Array.from(groups.values()).sort((a, b) =>
    a.series.localeCompare(b.series, 'en', { numeric: true })
  );
  sorted.forEach(g => {
    g.markers.sort((a, b) =>
      dilutionSortKey_(getCodeDilution_(normalizeCode_(b.code))) -
      dilutionSortKey_(getCodeDilution_(normalizeCode_(a.code)))
    );
  });
  return sorted;
}

// Distribute series-groups across N target columns, respecting "no series gets
// split" — each group is assigned to exactly one column. Greedy balancing aims
// for ~equal marker counts per column.
function distributeSeriesAcrossCols_(seriesGroups, numCols) {
  if (numCols <= 1) return [seriesGroups];
  const total = seriesGroups.reduce((s, g) => s + g.markers.length, 0);
  const perCol = total / numCols;
  const cols = [];
  let current = [];
  let count = 0;
  let idx = 0;
  for (const g of seriesGroups) {
    if (idx < numCols - 1 && count > 0 && count + g.markers.length > perCol * (idx + 1)) {
      cols.push(current);
      current = [];
      idx++;
    }
    current.push(g);
    count += g.markers.length;
  }
  cols.push(current);
  while (cols.length < numCols) cols.push([]);
  return cols;
}

function createRangeTab_(rangeName, includeCodes, options) {
  options = options || {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sketch = ss.getSheetByName(SHEET_NAME);
  if (!sketch) throw new Error('Sketch sheet "' + SHEET_NAME + '" not found');

  // 1. Recreate target tab right after Sketch, with grid lines hidden.
  const existing = ss.getSheetByName(rangeName);
  if (existing) ss.deleteSheet(existing);
  const target = ss.insertSheet(rangeName, sketch.getIndex());
  target.setHiddenGridlines(true);

  // 2. Read Sketch data.
  const data = sketch.getDataRange().getValues();
  const numRows = data.length;
  const numCols = data[0].length;

  // 3. Find marker positions, group by source column.
  const colToMarkers = {};
  for (let r = 0; r < numRows; r++) {
    for (let c = 0; c < numCols; c++) {
      if (data[r][c] === null || data[r][c] === undefined || data[r][c] === '') continue;
      const raw = String(data[r][c]).trim();
      if (!CODE_RE.test(raw)) continue;
      const col = c + 1, row = r + 1;
      if (!colToMarkers[col]) colToMarkers[col] = [];
      colToMarkers[col].push({ code: raw, row });
    }
  }
  Object.keys(colToMarkers).forEach(col => {
    colToMarkers[col].sort((a, b) => a.row - b.row);
  });

  // 4. Read row 2 family headers; carry forward across blank cells.
  const headerValues = data[1] || [];
  const colToFamily = {};
  let currentFamily = '';
  for (let c = 0; c < numCols; c++) {
    const v = String(headerValues[c] || '').trim();
    if (v) currentFamily = v;
    colToFamily[c + 1] = currentFamily;
  }

  // 5. Group source cols by family in left-to-right order.
  const familyToSourceCols = {};
  const familyOrder = [];
  Object.keys(colToMarkers).map(Number).sort((a, b) => a - b).forEach(col => {
    const family = colToFamily[col] || '';
    if (!(family in familyToSourceCols)) {
      familyToSourceCols[family] = [];
      familyOrder.push(family);
    }
    familyToSourceCols[family].push(col);
  });

  // 6. Plan layout. Two modes:
  //    - default: each kept source col gets its own target pair (Classic).
  //    - consolidateFamilies: each family gets a fixed col count (Ciao);
  //      markers from all the family's source cols are grouped by series and
  //      distributed across the family's target cols.
  //    Stride is uniform: checkbox + code + gap (3 cols per pair).
  const placements = [];                      // {row, checkboxCol, codeCol, rawCode, code, bg, fg}
  const familyTargetSpans = [];               // {family, startCheckboxCol}
  const targetColSourceMap = {};              // target checkbox col -> source col (for width copy)
  let nextCheckboxCol = 2;

  familyOrder.forEach(family => {
    const sourceCols = familyToSourceCols[family];
    // All in-range markers from this family
    const familyMarkers = [];
    sourceCols.forEach(col => {
      colToMarkers[col].forEach(m => {
        if (includeCodes.has(normalizeCode_(m.code))) familyMarkers.push(m);
      });
    });
    if (!familyMarkers.length) return;

    // Decide column distribution
    let colDistribution; // [{ markers: [...], sourceColForWidth: int }]
    if (options.consolidateFamilies) {
      const prefix = getCodePrefix_(normalizeCode_(familyMarkers[0].code));
      let n;
      if (options.familyColOverrides && options.familyColOverrides[prefix] !== undefined) {
        n = options.familyColOverrides[prefix];
      } else if (options.maxMarkersPerCol) {
        n = Math.max(1, Math.ceil(familyMarkers.length / options.maxMarkersPerCol));
      } else {
        n = options.defaultColsPerFamily || 1;
      }
      const seriesGroups = groupBySeriesOrdered_(familyMarkers);
      const distribution = distributeSeriesAcrossCols_(seriesGroups, n);
      colDistribution = distribution.map(seriesArr => {
        const markers = [];
        seriesArr.forEach(sg => sg.markers.forEach(m => markers.push(m)));
        return { markers, sourceColForWidth: sourceCols[0] };
      });
    } else {
      colDistribution = sourceCols.map(sc => {
        const m = colToMarkers[sc].filter(x => includeCodes.has(normalizeCode_(x.code)));
        return { markers: m, sourceColForWidth: sc };
      }).filter(c => c.markers.length > 0);
    }

    const startCheckboxCol = nextCheckboxCol;
    colDistribution.forEach(col => {
      if (!col.markers.length) return;
      const targetCheckboxCol = nextCheckboxCol;
      const targetCodeCol = nextCheckboxCol + 1;
      targetColSourceMap[targetCheckboxCol] = col.sourceColForWidth;

      let row = 4;
      col.markers.forEach(m => {
        const code = normalizeCode_(m.code);
        const bg = COPIC_HEX[code];
        const fg = bg ? textColorFor_(code, bg) : null;
        placements.push({
          row,
          checkboxCol: targetCheckboxCol,
          codeCol: targetCodeCol,
          rawCode: m.code,
          code, bg, fg
        });
        row += 2;
      });
      nextCheckboxCol += 3; // checkbox + code + gap
    });

    familyTargetSpans.push({ family, startCheckboxCol });
  });

  // 7. Determine grid dimensions.
  const totalCols = nextCheckboxCol - 1;
  const maxTargetRow = placements.reduce((max, p) => Math.max(max, p.row), 4);

  // 8. Build 2D value grid for one bulk setValues call.
  const valueGrid = [];
  for (let r = 0; r < Math.max(maxTargetRow, 2); r++) {
    valueGrid.push(new Array(totalCols).fill(''));
  }
  placements.forEach(p => {
    valueGrid[p.row - 1][p.codeCol - 1] = p.rawCode;
    valueGrid[p.row - 1][p.checkboxCol - 1] = false;
  });
  familyTargetSpans.forEach(span => {
    valueGrid[1][span.startCheckboxCol - 1] = span.family;
  });

  target.getRange(1, 1, valueGrid.length, totalCols).setValues(valueGrid);

  // 8b. Force left-alignment on all cells. Sheets right-aligns numeric values
  //     by default, which would push "0", "100", "110" to the right edge of
  //     their cells; we want every marker code to sit flush with the left.
  target.getRange(1, 1, valueGrid.length, totalCols).setHorizontalAlignment('left');

  // 9. Checkboxes (single rangeList call).
  const checkboxA1s = placements.map(p => colNumberToA1_(p.checkboxCol) + p.row);
  if (checkboxA1s.length) target.getRangeList(checkboxA1s).insertCheckboxes();

  // 10. Family headers bold.
  familyTargetSpans.forEach(span => {
    target.getRange(2, span.startCheckboxCol).setFontWeight('bold');
  });

  // 11. CF rules in one shot. Apply bold for markers in BOLD_WHEN_TICKED
  //     (blender "0" etc. — where the colour change alone is too subtle).
  const rules = placements.filter(p => p.bg).map(p => {
    const checkboxA1 = colNumberToA1_(p.checkboxCol) + p.row;
    const formula = '=$' + checkboxA1.replace(/(\d+)/, '$$$1');
    const range = target.getRange(p.row, p.checkboxCol, 1, 2);
    const builder = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(formula)
      .setBackground(p.bg)
      .setFontColor(p.fg)
      .setRanges([range]);
    if (BOLD_WHEN_TICKED.has(p.code)) builder.setBold(true);
    return builder.build();
  });
  target.setConditionalFormatRules(rules);

  // 12. Column widths: copy column A first, then per pair (checkbox + code + gap).
  target.setColumnWidth(1, sketch.getColumnWidth(1));
  Object.keys(targetColSourceMap).forEach(targetCheckboxColStr => {
    const targetCheckboxCol = parseInt(targetCheckboxColStr);
    const sourceCol = targetColSourceMap[targetCheckboxColStr];
    target.setColumnWidth(targetCheckboxCol,     sketch.getColumnWidth(sourceCol - 1)); // checkbox
    target.setColumnWidth(targetCheckboxCol + 1, sketch.getColumnWidth(sourceCol));     // code
    target.setColumnWidth(targetCheckboxCol + 2, sketch.getColumnWidth(sourceCol + 1)); // gap
  });

  // 13. Row heights from Sketch — copy every row, including row 1 (which on
  //     Sketch has its own custom height) all the way through Sketch's max
  //     row, so the new tab matches Sketch's vertical rhythm exactly.
  const sketchMaxRowsForHeights = sketch.getMaxRows();
  for (let r = 1; r <= sketchMaxRowsForHeights; r++) {
    target.setRowHeight(r, sketch.getRowHeight(r));
  }

  // 14. Borders (one per pair).
  const BORDER_STYLE_LOCAL = SpreadsheetApp.BorderStyle.SOLID;
  placements.forEach(p => {
    if (!p.bg) return;
    const colour = BORDER_OVERRIDE[p.code] || p.bg;
    target.getRange(p.row, p.checkboxCol, 1, 2)
      .setBorder(true, true, true, true, false, null, colour, BORDER_STYLE_LOCAL);
  });

  // 15. Unticked-state text colour, batched by colour.
  const byColor = {};
  placements.forEach(p => {
    if (!p.bg) return;
    let chosen;
    if (UNTICKED_OVERRIDE[p.code]) {
      chosen = UNTICKED_OVERRIDE[p.code];
    } else {
      const tonalFg = tonalText_(p.bg);
      chosen = relativeLuminance_(tonalFg) <= UNTICKED_DARK_THRESHOLD ? tonalFg : p.bg;
    }
    const a1 = colNumberToA1_(p.codeCol) + p.row;
    if (!byColor[chosen]) byColor[chosen] = [];
    byColor[chosen].push(a1);
  });
  Object.keys(byColor).forEach(hex => {
    target.getRangeList(byColor[hex]).setFontColor(hex);
  });

  // 16. Trim trailing rows so the tab's max row count matches Sketch.
  const sketchMaxRows = sketch.getMaxRows();
  const targetCurrentMaxRows = target.getMaxRows();
  if (targetCurrentMaxRows > sketchMaxRows) {
    target.deleteRows(sketchMaxRows + 1, targetCurrentMaxRows - sketchMaxRows);
  }

  Logger.log('Created tab "' + rangeName + '" with ' + placements.length + ' markers across '
             + Object.keys(targetColSourceMap).length + ' columns and '
             + familyTargetSpans.length + ' families.');
}

// ---- bulk checkbox helpers --------------------------------------------------
//
// tickAll() and untickAll() flip every checkbox in the ACTIVE tab — whichever
// tab you're currently viewing when you run the function. Detection: a cell
// whose value comes back as a JS boolean from getValues() is treated as a
// checkbox. Bulk update via getRangeList().check() / .uncheck().

function tickAll()   { setAllCheckboxes_(true);  }
function untickAll() { setAllCheckboxes_(false); }

function setAllCheckboxes_(checked) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  if (!sheet) throw new Error('No active sheet');

  const data = sheet.getDataRange().getValues();
  // Collect only cells that actually need to change. Skipping no-ops makes
  // re-runs near-instant and reduces the work the Sheets-side CF rule engine
  // has to do when many cells flip at once.
  const a1s = [];
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    for (let c = 0; c < row.length; c++) {
      if (typeof row[c] === 'boolean' && row[c] !== checked) {
        a1s.push(colNumberToA1_(c + 1) + (r + 1));
      }
    }
  }

  if (!a1s.length) {
    Logger.log('Nothing to do on "' + sheet.getName() + '" — all checkboxes already ' + (checked ? 'ticked' : 'unticked') + '.');
    return;
  }

  // Single round-trip: one rangeList call covers every cell that needs flipping.
  const rangeList = sheet.getRangeList(a1s);
  if (checked) rangeList.check(); else rangeList.uncheck();

  Logger.log((checked ? 'Ticked' : 'Unticked') + ' ' + a1s.length + ' checkbox' + (a1s.length === 1 ? '' : 'es') + ' on "' + sheet.getName() + '".');
}
