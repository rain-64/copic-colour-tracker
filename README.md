# Copic Colour Tracker

[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-lightgrey.svg?logo=creativecommons)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

A Google Sheets template for keeping track of which Copic markers you own, laid out like the old printed Copic colour trackers.

I made this for myself, then thought other people might find it useful, so I'm sharing it :)

[**Open the template →**](https://docs.google.com/spreadsheets/d/1-J6vhDvlmOttUpVESIzs4ZYQA-7QcO7RRf-p6mhNtPE/copy)

(The link asks Google Sheets to make a copy. You'll get your own private, editable version in your own Google Drive. Nothing syncs back to me.)

![Sketch tab overview](screenshots/01-sketch-overview.png)

## Why I made this

Copic publishes an official app for tracking your collection, but the way it's structured didn't work for me. What I really liked were the old printed Copic colour charts: every marker in the range laid out in front of you in one clean grid. Tick the ones you own, leave gaps for the ones you don't, and the whole picture sits in front of you at a glance (including, and especially, the gaps).

I wanted that feeling back. Building an actual app would have been more work than I had time for, so I built it as a spreadsheet instead, with a bit of automation behind the scenes that handles the colours and the layout.

## What you get

Three pre-built tabs, one for each of the three main Copic ranges:

| Tab | Markers | Notes |
|---|---|---|
| **Sketch** | 358 | The full Sketch range, in a series-per-column layout. |
| **Ciao** | 179 | The smaller Ciao range. |
| **Classic** | 213 | The Classic range. |

(Copic's marketing rounds Ciao up to 180 colours and Classic to 214, but their own complete listings on [copic.jp](https://copic.jp/) count 179 and 213. The numbers above match the actual lineup.)

Each marker is a checkbox sitting next to its code:

- **Unticked.** The cell shows the code in coloured text on white, with a thin coloured frame around the pair. An unticked column of blues still reads as a band of blues, so you can see at a glance which ones you're missing.
- **Ticked.** The cell fills with that marker's actual ink colour. The text colour is automatically chosen to stay legible (light fills get dark text in the same hue family, dark fills get light text in the same hue family).

![Close-up: ticked and unticked pairs](screenshots/02-marker-pair-closeup.png)

## Quick start

1. Click [the template link](https://docs.google.com/spreadsheets/d/1-J6vhDvlmOttUpVESIzs4ZYQA-7QcO7RRf-p6mhNtPE/copy). Google Sheets will ask if you'd like to make a copy. Say yes.
2. Open the tab that matches your collection: Sketch, Ciao, or Classic.
3. Tick the markers you own. The colours fill in as you go.

That's the whole feature. There's nothing to install, nothing to configure, and nothing to remember next time you open it.

## FAQ

**Why does the Ciao tab show 179 colours when Copic says 180?**

Copic's marketing rounds the count up. Their own complete listing on [copic.jp](https://copic.jp/) lists 179 distinct codes. Same story for Classic (213 listed, 214 marketed) and Sketch (358 in both). The template uses the listed counts because they're the ones you can own.

**Why are the dilutions in each column sorted high-to-low?**

Within each colour series (colour family + ink number), the dilutions run from 9 at the top all the way down to 0, 00, 000, 0000 at the bottom. It's the inverse of how [copic.jp](https://copic.jp/) lists them.

As I see it, the higher the dilution number, the purer the ink. 9 sits at the top as the most saturated "original" version, and the lighter shades trail below it, getting progressively closer to plain blender as the zeros pile up. It feels more intuitive to me this way. If your brain works the other way round, and you want an inverted version, please [open an issue on GitHub](https://github.com/rain-64/copic-colour-tracker/issues); if there are enough requests I'll create an inverted version.

**Is this maintained?**

Yes. I use it myself and I keep it up to date. If you find a wrong colour, a missing marker, or anything else odd, please [open an issue on GitHub](https://github.com/rain-64/copic-colour-tracker/issues) and I'll do my best to sort it out. Pull requests are welcome too :)

**Can I add markers that aren't in the template?**

Yes. Drop the marker code as plain text into any cell, with an empty cell to its left for the checkbox. If you want to wire up the colour fill, see the technical appendix.

**Will I lose my data?**

The copy you make is yours. It sits in your own Google Drive under your own account, like any other Google Sheet. The link in this README only ever opens a fresh copy, so even if I change the original template later, your existing copy is unaffected.

**Where do the colours come from?**

The hex values are cross-validated between [swatchtool.com/copic](https://swatchtool.com/copic) and [blog.paigeedraw.com](http://blog.paigeedraw.com/2012/07/copic-marker-color-rgb-hex-conversion.html), with a handful eyedropped from [copic.jp](https://copic.jp/en/about/color-system/) where the two original sources disagreed. They're approximations of ink, on a screen, at one moment in time. They will not match a printed swatch perfectly and they will look slightly different on every monitor. For colour-matching work, always trust an ink swatch on the paper you actually use.

## Credits

Thanks to:

- [swatchtool.com](https://swatchtool.com/), [blog.paigeedraw.com](http://blog.paigeedraw.com/), and [copic.jp](https://copic.jp/) for the colour data.
- Copic / Too Marker Products for making the markers in the first place.

---

## Technical appendix

You don't need any of this to use the tracker. It's here for the curious and for anyone who wants to tinker.

All the visual behaviour (the coloured fills, the frames, the unticked-state text colour, the auto-generated subset tabs) is driven by a single Google Apps Script file in this repo: [`apps-script/copic-cf-rules.gs`](apps-script/copic-cf-rules.gs).

You can read or edit it inside your own copy of the spreadsheet via Extensions → Apps Script. Functions you can run from the script editor's Run menu:

| Function | What it does |
|---|---|
| `tickAll()` | Tick every checkbox in the currently active tab. |
| `untickAll()` | Untick every checkbox in the currently active tab. |
| `createCiaoTab()` | Rebuild the Ciao tab from Sketch. Replaces the existing Ciao tab, so any manual edits to it will be lost. |
| `createClassicTab()` | Rebuild the Classic tab from Sketch. Same caveat. |
| `applyBorders()` | Refresh the coloured frames around each marker pair. |
| `applyUntickedTextColors()` | Refresh the unticked-state text colour, cell by cell. |
| `apply()` / `dryRun()` | Add (or preview) conditional formatting rules for any marker cells that don't already have one. |
| `syncRules()` / `syncRulesBinary()` | Push hex value updates from the script into the sheet's existing conditional formatting rules. The binary variant uses black/white text instead of the tonal approach. |

The header comment block at the top of the script explains the visual design choices (the tonal text colour algorithm, the WCAG (Web Content Accessibility Guidelines) luminance threshold for choosing dark vs light text, and so on) and the provenance of every hex value.

## Licence

This work is licensed under [CC BY-NC-SA 4.0](LICENSE). You're welcome to copy, modify, and share it for non-commercial purposes, as long as you credit Rain64 and release any modifications under the same licence.

Hex values and Copic colour codes are factual data, not subject to copyright, and not affected by this licence.

"Copic" and the Copic colour code system are trademarks of Too Marker Products. This is an unofficial, fan-made tool and is not affiliated with or endorsed by Copic.

---

Made by [Rain64](https://github.com/rain-64).
