# PDF X-Change Tools

JavaScript add-ins for PDF-XChange Editor (tested on v10).

## AreaLabel.js

Adds a centred label to every area measurement on a drawing:

```
AREA:
110.18 m2
```

It adds five buttons to the **Add-on Tools** tab, and the same commands under **Tools > Area Labels**:

| Button | What it does |
|---|---|
| Label Areas | Labels every area / polygon on the current page |
| Label Pages... | Labels the pages you type, e.g. `5` or `4, 6-12` (defaults to the current page) |
| Label Areas (All) | Labels every page |
| Calibrate | Sets the drawing scale for areas drawn on an uncalibrated page |
| Remove Area Labels | Deletes every label this tool made, on every page |

Running it again replaces the labels it made before, so you don't get duplicates.

### Install

1. Copy `AreaLabel.js` to
   `%APPDATA%\Tracker Software\PDFXEditor\3.0\JavaScripts\`
   (create the `JavaScripts` folder if it is missing).
2. Restart PDF-XChange Editor.
3. If no buttons appear, turn on **Edit > Preferences > JavaScript > Enable JavaScript**, then restart.

### What gets labelled

- Every **Polygon** annotation (the Area tool, and anything else drawn as a polygon).
- **Rectangles** drawn with the Area rectangle tool (Square annotations whose subject contains "Area"). Plain rectangles are skipped.

### Where the number comes from

1. **Calibrated page (recommended).** Calibrate in PDF-XChange first (Quick Launch `Ctrl+.` > *Calibrate*, units m), then draw with the **Area** tool. Each shape stores its measured value in its comment, and the label uses that value, so it matches PDF-XChange's own measurement. `m2`, `m²`, `sq m`, `sqm`, `ft2`/`sq ft` and `mm2`/`sq mm` are recognised; ft² and mm² are converted to m².
2. **Uncalibrated page.** PDF-XChange's default is "1 pt = 1 ft". The tool detects this (the ft² value equals the shape's size in PDF points) and ignores that value. It then works out the area from the shape's corners and a scale you set:
   - Click **Calibrate** and enter the scale from the title block (e.g. `1:200`). This is only correct when the PDF is at true sheet size (e.g. an A1 drawing on an A1 page).
   - If the sheet was printed smaller, type the true area in one shape's comment as `CAL=110.18`, go to that page, click **Calibrate** and enter `CAL`. The tool works out the scale from that shape. You can then delete `CAL=...` from the comment.

   If you label before setting a scale, the tool asks for one and then runs again.

The scale is saved inside that PDF (document property `ALmpp`), so each binder keeps its own scale. Save the PDF to keep it. If the property can't be written, the scale lasts only until the editor is closed.

### Settings

Edit the `AL_CFG` block at the top of the file, then restart the editor:

| Setting | Default | Meaning |
|---|---|---|
| `PREFIX` | `"AREA:"` | First line of the label |
| `UNIT` | `"m2"` | Unit text after the value (the value is always m²; this is only the text shown) |
| `DECIMALS` | `2` | Decimal places |
| `FONT` | `"Helvetica"` | Label font |
| `SIZE` | `10` | Font size, pt |
| `COLOR` | `["RGB", 1, 0, 0]` | Text colour (red) |
| `TAG` | `"AREALBL_"` | Name prefix of labels this tool makes. If you change it, the tool can no longer find or remove labels made under the old prefix |
| `AUTHOR` | `"AreaLabel"` | Author shown on each label |

### Notes

- The label goes at the centre of the shape. For L- or U-shaped rooms, where the centre falls outside the shape, it is moved to the most open spot inside. Labels follow the page rotation.
- Revision clouds drawn with the polygon tool are labelled too. Use **Remove Area Labels** or Ctrl+Z to clear unwanted ones.
- Labels are FreeText annotations named `AREALBL_<shape name>`. That name is how the tool finds and replaces its own labels. A shape with no name is given one (`ALP_...`) the first time it is labelled.
- Deleting a shape does not delete its label. Re-running won't remove it either; use **Remove Area Labels**, then label again.
