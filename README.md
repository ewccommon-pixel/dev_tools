# dev_tools

Development tools with AI.

| Tool | What it does |
| --- | --- |
| [dwg-dxf-converter](dwg-dxf-converter/) | DWG to DXF, DXF to DWG, and DWG/DXF to PDF with PNG previews, from the command line |
| [PDF X-Change Tools / AreaLabel](PDF%20X-Change%20Tools/AreaLabel/) | PDF-XChange Editor add-in that puts an "AREA: 110.18 m2" label inside every area measurement on a drawing |

## dwg-dxf-converter

Requires Windows, AutoCAD or AutoCAD LT 2024+ (installed and licensed), Git Bash, and Python with `pymupdf` for PDF output.

```bash
bash dwg-dxf-converter/scripts/dwg-convert.sh pdf drawing.dwg -o out --png
bash dwg-dxf-converter/scripts/dwg-convert.sh --help
```

To use it as a Claude Code skill, copy the `dwg-dxf-converter` folder into `~/.claude/skills/`.

See [SKILL.md](dwg-dxf-converter/SKILL.md) for behaviour and limitations.

## PDF X-Change Tools

JavaScript add-ins for PDF-XChange Editor (tested on v10).

**AreaLabel.js** labels area and polygon markups with their area in m². It adds buttons to the **Add-on Tools** tab to label the current page, chosen pages, or every page, to set a drawing scale for uncalibrated pages, and to remove the labels.

Install: copy `AreaLabel.js` to `%APPDATA%\Tracker Software\PDFXEditor\3.0\JavaScripts\` and restart the editor.

See [the AreaLabel README](PDF%20X-Change%20Tools/AreaLabel/README.md) for calibration, settings and limitations.
