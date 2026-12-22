# Stormwater Infiltration Workbook

A browser app from Kindred Hydro for analyzing stormwater infiltration field tests and sizing infiltration facilities. It follows the methods in the *Infiltration Guide* (Near-Term Action 2018-0827) and reproduces the Kindred Hydro Excel infiltration templates, with the corrections listed on the app's Lookup Tables page.

## What it does

- **Site information:** per-test site, access, traffic, safety and hydrant details, matching the Tested Drywells tracking workbook. Downloadable as CSV.
- **Field tests (Kb):** pit and well tests, from pasted logger data or an imported Excel workbook (one test per sheet). It calculates bulk hydraulic conductivity, the shape factor, α*, M<sub>test</sub> and M<sub>soil</sub>.
- **Determining the USCS class** and **Selecting the soil type**, following Section 4.1 of the guide.
- **Design Kd:** applies the flow, recharge, test well, mounding, clogging and uncertainty correction factors.
- **Facility capacity:** builds rating tables and curves for horizontal facilities and drywells. You can copy a table for WWHM or MGS Flood, or download it as CSV.
- **Mounding screening.**
- **Summary report** that you can download as HTML.

## Using it

Open `index.html` in any modern browser. Everything runs in the browser and nothing is uploaded.

- Your work is saved in the browser automatically.
- Use **Save** and **Open** to keep project files (`.json`).
- Importing Excel workbooks loads the SheetJS library from cdnjs, so that feature needs an internet connection.

## Building

`index.html` is generated from the files in `src/`:

```
python3 build.py
```

- `src/shell.html`: page layout and styles
- `src/engine.js`: calculation engine
- `src/app.js`: user interface
- `src/logo.webp`: logo, embedded into the page when it is built

## Disclaimer

This app is a calculation aid. Results should be reviewed by a qualified professional before they are used for design.

© 2026 Kindred Hydro. All rights reserved.
