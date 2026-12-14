# dev_tools

Development tools with AI.

| Tool | What it does |
| --- | --- |
| [dwg-dxf-converter](dwg-dxf-converter/) | DWG to DXF, DXF to DWG, and DWG/DXF to PDF with PNG previews, from the command line |

## dwg-dxf-converter

Requires Windows, AutoCAD or AutoCAD LT 2024+ (installed and licensed), Git Bash, and Python with `pymupdf` for PDF output.

```bash
bash dwg-dxf-converter/scripts/dwg-convert.sh pdf drawing.dwg -o out --png
bash dwg-dxf-converter/scripts/dwg-convert.sh --help
```

To use it as a Claude Code skill, copy the `dwg-dxf-converter` folder into `~/.claude/skills/`.

See [SKILL.md](dwg-dxf-converter/SKILL.md) for behaviour and limitations.
