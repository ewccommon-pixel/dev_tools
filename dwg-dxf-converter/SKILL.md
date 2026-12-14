---
name: dwg-dxf-converter
description: Convert AutoCAD drawings from the command line - DWG to DXF, DXF to DWG, and DWG/DXF to PDF (with PNG previews). Use whenever a task involves reading, viewing, searching, checking or producing .dwg or .dxf files; DWG is binary and cannot be read directly.
---

# DWG / DXF converter

Runs AutoCAD's headless core console (`accoreconsole.exe`), so no AutoCAD window opens. A drawing takes a few seconds.

## Run it

Script: `scripts/dwg-convert.sh` in this skill's folder. Replace `<skill-dir>` below with that folder's full path.

From the Bash tool (Git Bash):

```bash
CONV="<skill-dir>/scripts/dwg-convert.sh"
bash "$CONV" pdf "path/to/drawing.dwg" -o "out" --png     # to look at it
bash "$CONV" dxf "path/to/drawing.dwg" -o "out"           # to read its data
bash "$CONV" dwg "out/drawing.dxf" -o "out/dwg"           # back to DWG
bash "$CONV" pdf "folder/of/drawings" -r -o "out"         # batch, with subfolders
```

From PowerShell (`bash` is not on its PATH):

```powershell
& "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe" '<skill-dir>\scripts\dwg-convert.sh' pdf 'path\to\drawing.dwg' -o out --png
```

`--help` lists every option. Always quote paths.

Written files are printed on stdout, one per line. Warnings and errors go to stderr. Exit code 1 means at least one file failed (a batch carries on past it), 2 means bad arguments or missing software.

## Behaviour

- Sources are never modified. AutoCAD works on a temporary copy.
- Output goes to `./_converted/` unless `-o` is given. For work files use your scratchpad, not the shared project folders.
- **Existing outputs are skipped.** Use `--force` after a source drawing changes.
- Folder batches take a while (roughly 4 s per drawing). Run large ones in the background.

## Looking at a drawing

Use `pdf --png`, then Read the `_p1.png`. Sheets are large, so small text is unreadable at a glance. Crop the area you need at higher resolution (fractions of the page: left, top, right, bottom):

```bash
python -I -c "
import pymupdf,sys
p=pymupdf.open(sys.argv[1])[0]; r=p.rect
p.get_pixmap(dpi=250, clip=pymupdf.Rect(.7*r.width,.7*r.height,r.width,r.height)).save(sys.argv[2])
" drawing.pdf crop.png
```

Pages: by default (`--space auto`) each paper layout that has content, or model space if there is none. If a sheet looks empty or incomplete, retry with `--space all` or `--space model`. Plots are fit to the page (A1 by default) and are **not to scale**, so never measure from them. Monochrome unless `--color`.

## Reading drawing data

Convert to DXF and use `ezdxf`. PDF text from AutoCAD's SHX fonts is often not searchable, so get text from the DXF.

If Windows Application Control blocks `ezdxf`'s compiled extension, set `EZDXF_DISABLE_C_EXT=1`:

```bash
EZDXF_DISABLE_C_EXT=1 python - <<'EOF'
import ezdxf
doc = ezdxf.readfile("out/drawing.dxf")
for layout in doc.layouts:
    for e in layout.query("TEXT MTEXT"):
        print(layout.name, e.dxf.layer, e.plain_text())
EOF
```

Much drawing text sits inside blocks (`INSERT`): check `e.attribs` and `doc.blocks` too.

DXF files are several times larger than the DWG. Never Read one whole.

## Warnings to pass on to the user

- `missing xref X -> path`: that content is absent from the PDF. The tool copies xrefs it finds beside the drawing; others (such as old `C:\CAD\...` paths) cannot be recovered.
- `Substituting [simplex.shx] for [...]`: a font is not installed, so text spacing may differ from the original.
- Old page setups (printers, `.ctb` pen tables) are deliberately ignored, so line weights and shading can differ from the issued PDF.

## Requirements

AutoCAD or AutoCAD LT 2024+ installed and licensed, Git Bash, and Python with `pymupdf` for PDF. Set `ACCORECONSOLE` or `PYTHON` to override detection.
