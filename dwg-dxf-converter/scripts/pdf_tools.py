"""Merge the single-page PDFs from a plot run, and optionally render PNG previews.

usage: pdf_tools.py PAGE_DIR OUT_PDF [--png DPI]
Prints every file written, one per line.
"""
import sys
from pathlib import Path

import pymupdf


def main() -> None:
    page_dir, out_pdf = Path(sys.argv[1]), Path(sys.argv[2])
    dpi = int(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[3] == "--png" else 0

    merged = pymupdf.open()
    for page in sorted(page_dir.glob("page*.pdf")):
        with pymupdf.open(page) as part:
            merged.insert_pdf(part)
    merged.save(out_pdf, garbage=3, deflate=True)
    print(out_pdf.as_posix())

    # Previews from an earlier run would otherwise linger and look current.
    prefix = out_pdf.stem + "_p"
    for old in out_pdf.parent.iterdir():
        if old.suffix == ".png" and old.stem.startswith(prefix) and old.stem[len(prefix):].isdigit():
            old.unlink()

    if dpi:
        for number, page in enumerate(merged, start=1):
            png = out_pdf.with_name(f"{prefix}{number}.png")
            page.get_pixmap(dpi=dpi).save(png)
            print(png.as_posix())


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    main()
