/* =====================================================================
   AreaLabel.js  -  PDF-XChange Editor add-in
   Puts a centred red label  "AREA:\r110.18 m2"  inside every
   area / polygon markup on the page.

   Toolbar buttons (Add-on Tools toolbar) and menu items:
     Label Areas            - current page
     Label Pages...         - pages you choose, e.g. 4, 6-12
     Label Areas (All)      - every page
     Calibrate              - set drawing scale (1:200) for areas drawn uncalibrated
     Remove Area Labels     - delete every label this tool made

   Where the number comes from, in order:
     1. the markup's own comment text, if it holds an area
        (e.g. "110.18 sq m", "110.18 m2", "110.18 m²")
     2. the shape's corners x the scale set with "Calibrate"

   Re-running replaces the labels it made before (no duplicates).
   ===================================================================== */

var AL_CFG = {
    PREFIX:   "AREA:",
    UNIT:     "m2",
    DECIMALS: 2,
    FONT:     "Helvetica",   // Arial look-alike
    SIZE:     10,            // pt
    COLOR:    ["RGB", 1, 0, 0],
    TAG:      "AREALBL_",    // name prefix of labels this tool makes
    AUTHOR:   "AreaLabel"
};

/* ---------- geometry ---------- */

function AL_pts(annot) {
    var v = annot.vertices, p = [], i;
    if (!v || !v.length) return null;
    if (typeof v[0] === "object") {                 // [[x,y],[x,y],...]
        for (i = 0; i < v.length; i++) p.push([Number(v[i][0]), Number(v[i][1])]);
    } else {                                        // [x,y,x,y,...]
        for (i = 0; i + 1 < v.length; i += 2) p.push([Number(v[i]), Number(v[i + 1])]);
    }
    if (p.length > 1) {                             // drop closing duplicate
        var a = p[0], b = p[p.length - 1];
        if (a[0] === b[0] && a[1] === b[1]) p.pop();
    }
    return p.length >= 3 ? p : null;
}

function AL_rectPts(r) {                            // Square annot -> 4 corners
    var x1 = Math.min(r[0], r[2]), x2 = Math.max(r[0], r[2]);
    var y1 = Math.min(r[1], r[3]), y2 = Math.max(r[1], r[3]);
    return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
}

function AL_inside(pt, p) {
    var c = false, i, j;
    for (i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (((p[i][1] > pt[1]) !== (p[j][1] > pt[1])) &&
            (pt[0] < (p[j][0] - p[i][0]) * (pt[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]))
            c = !c;
    }
    return c;
}

/* returns {area: pt^2, cx, cy} - cx/cy is a point guaranteed inside when possible */
function AL_geom(p) {
    var A = 0, cx = 0, cy = 0, i, n = p.length;
    var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (i = 0; i < n; i++) {
        var a = p[i], b = p[(i + 1) % n];
        var cr = a[0] * b[1] - b[0] * a[1];
        A += cr; cx += (a[0] + b[0]) * cr; cy += (a[1] + b[1]) * cr;
        minx = Math.min(minx, a[0]); maxx = Math.max(maxx, a[0]);
        miny = Math.min(miny, a[1]); maxy = Math.max(maxy, a[1]);
    }
    A /= 2;
    if (Math.abs(A) < 1e-9) return null;
    cx /= (6 * A); cy /= (6 * A);
    var c = [cx, cy];
    if (!AL_inside(c, p)) {                         // L / U shaped room
        var bc = [(minx + maxx) / 2, (miny + maxy) / 2];
        if (AL_inside(bc, p)) c = bc;
        else c = AL_bestInside(p, minx, miny, maxx, maxy) || c;
    }
    return { area: Math.abs(A), cx: c[0], cy: c[1] };
}

/* grid search: inside point furthest from the edges */
function AL_bestInside(p, minx, miny, maxx, maxy) {
    var best = null, bd = -1, N = 24, i, j;
    for (i = 1; i < N; i++) for (j = 1; j < N; j++) {
        var q = [minx + (maxx - minx) * i / N, miny + (maxy - miny) * j / N];
        if (!AL_inside(q, p)) continue;
        var d = AL_edgeDist(q, p);
        if (d > bd) { bd = d; best = q; }
    }
    return best;
}

function AL_edgeDist(q, p) {
    var m = 1e9, i, n = p.length;
    for (i = 0; i < n; i++) {
        var a = p[i], b = p[(i + 1) % n];
        var dx = b[0] - a[0], dy = b[1] - a[1];
        var L = dx * dx + dy * dy;
        var t = L ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) : 0;
        var ex = a[0] + t * dx - q[0], ey = a[1] + t * dy - q[1];
        m = Math.min(m, Math.sqrt(ex * ex + ey * ey));
    }
    return m;
}

/* ---------- area value ---------- */

/* Reads PDF-XChange's measured value from the comment and returns m2.
   ptArea = shape area in PDF points^2, used to spot an UNcalibrated
   page (PDF-XChange default "1 pt = 1 ft" -> ft2 value == pt2 area). */
function AL_areaFromText(s, ptArea) {
    if (!s) return null;
    s = String(s);
    var m = s.match(/([0-9][0-9,]*\.?[0-9]*)\s*(sq\.?\s*mm|mm2|mm²|sq\.?\s*ft|ft2|ft²|sq\.?\s*m\b|sqm\b|m2\b|m²|m\^2)/i);
    if (!m) return null;
    var v = parseFloat(m[1].replace(/,/g, ""));
    if (isNaN(v)) return null;
    var u = m[2].toLowerCase();
    if (u.indexOf("mm") >= 0) return v / 1e6;
    if (u.indexOf("ft") >= 0) {
        if (ptArea && Math.abs(v - ptArea) <= 0.01 * ptArea + 1) return null;  // uncalibrated
        return v * 0.09290304;
    }
    return v;
}

/* Scale (metres per PDF point) is saved inside each PDF's document
   properties, so every binder keeps its own. The JS "global" object is
   not used: PDF-XChange blocks reading it from another document. */
var AL_sessionMpp = null;                          // last scale typed (dialog default)
var AL_docScales = {};                              // fallback per file if info can't be written
var AL_PT_MM = 25.4 / 72;                           // 1 pt in mm

function AL_getScale(doc) {
    try {
        var v = parseFloat(doc.info.ALmpp);
        if (v > 0) return v;
    } catch (e) {}
    try { if (AL_docScales[doc.path] > 0) return AL_docScales[doc.path]; } catch (e) {}
    return null;
}

function AL_saveScale(doc, mpp) {
    AL_sessionMpp = mpp;
    try { AL_docScales[doc.path] = mpp; } catch (e) {}
    try { doc.info.ALmpp = String(mpp); } catch (e) {}
}

function AL_ratio(mpp) { return Math.round(mpp / (AL_PT_MM / 1000)); }

function AL_fail(where, e) {
    app.alert("Area Labels - " + where + " failed:\n\n" + e + (e && e.lineNumber ? "\n(line " + e.lineNumber + ")" : ""), 0, 0, "Area Labels");
}

function AL_doc(d) {
    if (d && typeof d.getAnnots === "function") return d;
    try { if (event && event.target && typeof event.target.getAnnots === "function") return event.target; } catch (e) {}
    return null;
}

/* ---------- collect markups ---------- */

function AL_targets(doc, page) {
    var out = [], list = doc.getAnnots({ nPage: page }) || [], i;
    for (i = 0; i < list.length; i++) {
        var a = list[i], p = null;
        if (a.type === "Polygon") p = AL_pts(a);
        else if (a.type === "Square" && /\b(Area)\b/.test(String(a.subject || ""))) p = AL_rectPts(a.rect);
        if (!p) continue;
        var g = AL_geom(p);
        if (!g) continue;
        out.push({ annot: a, geom: g, textArea: AL_areaFromText(a.contents, g.area) });
    }
    return out;
}

function AL_existingLabels(doc, page) {
    var map = {}, list = doc.getAnnots({ nPage: page }) || [], i;
    for (i = 0; i < list.length; i++) {
        var a = list[i];
        if (a.type === "FreeText" && a.name && a.name.indexOf(AL_CFG.TAG) === 0) map[a.name] = a;
    }
    return map;
}

/* ---------- main ---------- */

function AL_labelPage(doc, page, stats) {
    var items = AL_targets(doc, page), old = AL_existingLabels(doc, page);
    var rot = doc.getPageRotation(page) || 0, mpp = AL_getScale(doc), i;

    for (i = 0; i < items.length; i++) {
        var it = items[i], a = it.annot;

        var val = it.textArea;
        if (val === null) {
            if (!mpp) { stats.noScale++; continue; }
            val = it.geom.area * mpp * mpp;
        }

        if (!a.name || a.name.indexOf(AL_CFG.TAG) === 0) {
            a.name = "ALP_" + page + "_" + i + "_" + Math.round(it.geom.cx) + "_" + Math.round(it.geom.cy);
        }
        var lblName = AL_CFG.TAG + a.name;
        if (old[lblName]) { old[lblName].destroy(); delete old[lblName]; }

        var line2 = val.toFixed(AL_CFG.DECIMALS) + " " + AL_CFG.UNIT;
        var chars = Math.max(AL_CFG.PREFIX.length, line2.length);
        var w = chars * AL_CFG.SIZE * 0.62 + 8;
        var h = 2 * AL_CFG.SIZE * 1.25 + 6;
        if (rot === 90 || rot === 270) { var t = w; w = h; h = t; }

        doc.addAnnot({
            type: "FreeText",
            page: page,
            name: lblName,
            author: AL_CFG.AUTHOR,
            rect: [it.geom.cx - w / 2, it.geom.cy - h / 2, it.geom.cx + w / 2, it.geom.cy + h / 2],
            contents: AL_CFG.PREFIX + "\r" + line2,
            textFont: AL_CFG.FONT,
            textSize: AL_CFG.SIZE,
            textColor: AL_CFG.COLOR,
            alignment: 1,
            rotate: rot,
            fillColor: color.transparent,
            strokeColor: color.transparent,
            width: 0
        });
        stats.done++;
    }
}

function AL_run(doc, allPages, pages) {
    try {
        doc = AL_doc(doc);
        if (!doc) { app.alert("Open a PDF first.", 1, 0, "Area Labels"); return; }
        var stats = { done: 0, noScale: 0 }, p;
        if (!pages) {
            pages = [];
            if (allPages) { for (p = 0; p < doc.numPages; p++) pages.push(p); }
            else pages.push(doc.pageNum);
        }
        for (p = 0; p < pages.length; p++) AL_labelPage(doc, pages[p], stats);

        if (stats.noScale > 0) {
            var r = app.alert(stats.noScale + " area shape(s) were drawn on an uncalibrated page.\n\n" +
                              "Enter the drawing scale now (e.g. 1:200 from the title block)?", 2, 2, "Area Labels");
            if (r === 4 && AL_setScale(doc)) { AL_run(doc, allPages, pages); return; }
        }
        var where = allPages ? "all pages" : AL_pagesText(pages);
        if (stats.done === 0 && stats.noScale === 0)
            app.alert("No area / polygon markups found on " + where + ".", 3, 0, "Area Labels");
        else if (stats.done > 0)
            app.alert("Labelled " + stats.done + " area(s) on " + where + ".", 3, 0, "Area Labels");
    } catch (e) { AL_fail("Label Areas", e); }
}

/* "4, 6-12" -> [3,5,6,...,11]  (0-based, in order, no repeats); null if invalid */
function AL_parsePages(txt, n) {
    var parts = String(txt).replace(/\s/g, "").split(/[,;]/), seen = {}, out = [], i, k;
    for (i = 0; i < parts.length; i++) {
        if (parts[i] === "") continue;
        var m = parts[i].match(/^(\d+)(?:-(\d+))?$/);
        if (!m) return null;
        var a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
        if (a > b) { k = a; a = b; b = k; }
        if (a < 1 || b > n) return null;
        for (k = a; k <= b; k++) if (!seen[k]) { seen[k] = 1; out.push(k - 1); }
    }
    return out.length ? out : null;
}

function AL_pagesText(pages) {
    if (pages.length === 1) return "page " + (pages[0] + 1);
    var s = [], i;
    for (i = 0; i < pages.length; i++) s.push(pages[i] + 1);
    return "pages " + s.join(", ");
}

function AL_runPages(doc) {
    try {
        doc = AL_doc(doc);
        if (!doc) { app.alert("Open a PDF first.", 1, 0, "Label Pages"); return; }
        var def = String(doc.pageNum + 1), txt, pages;
        while (true) {
            txt = app.response({
                cQuestion: "Which pages?  (this PDF has " + doc.numPages + ")\n\n" +
                           "e.g.  5      or   4, 6-12",
                cTitle: "Label Pages",
                cDefault: def
            });
            if (txt === null) return;
            pages = AL_parsePages(txt, doc.numPages);
            if (pages) break;
            app.alert("Not understood: " + txt + "\n\nUse page numbers 1-" + doc.numPages +
                      ", separated by commas, with - for ranges.", 1, 0, "Label Pages");
            def = txt;
        }
        AL_run(doc, false, pages);
    } catch (e) { AL_fail("Label Pages", e); }
}

/* ---------- scale ---------- */

function AL_setScale(doc) {
  try {
    doc = AL_doc(doc);
    if (!doc) { app.alert("Open a PDF first.", 1, 0, "Calibrate"); return false; }
    var cur = AL_getScale(doc);
    var curTxt = cur ? ("Current scale for this PDF: 1:" + AL_ratio(cur)) : "Current scale for this PDF: not set";
    var s = app.response({
        cQuestion: curTxt + "\n\n" +
            "Type the scale from the title block, e.g.  1:200\n" +
            "(correct when the PDF is at true sheet size, e.g. A1 drawing on an A1 page)\n\n" +
            "Sheet printed smaller?  Type the true area in one shape's comment as  CAL=110.18,\n" +
            "then enter  CAL  here.",
        cTitle: "Calibrate",
        cDefault: cur ? "1:" + AL_ratio(cur) : (AL_sessionMpp ? "1:" + AL_ratio(AL_sessionMpp) : "1:200")
    });
    if (s === null) return false;
    s = String(s).replace(/\s/g, "");

    var m = s.match(/^1:([0-9.]+)$/) || s.match(/^([0-9.]+)$/);
    if (m && parseFloat(m[1]) > 0) {
        AL_saveScale(doc, AL_PT_MM / 1000 * parseFloat(m[1]));
        return true;
    }

    if (/^cal$/i.test(s)) {
        var list = doc.getAnnots({ nPage: doc.pageNum }) || [], i;
        for (i = 0; i < list.length; i++) {
            var a = list[i];
            var cm = a.contents && String(a.contents).match(/CAL\s*=\s*([0-9.,]+)/i);
            if (!cm) continue;
            var p = a.type === "Polygon" ? AL_pts(a) : (a.type === "Square" ? AL_rectPts(a.rect) : null);
            var g = p && AL_geom(p);
            if (!g) continue;
            var known = parseFloat(cm[1].replace(/,/g, ""));
            var mpp = Math.sqrt(known / g.area);
            AL_saveScale(doc, mpp);
            app.alert("Calibrated.  Equivalent scale about 1:" + AL_ratio(mpp) +
                      "\n\nYou can now delete CAL=... from that comment.", 3, 0, "Calibrate");
            return true;
        }
        app.alert("No shape on this page has a comment like  CAL=110.18", 1, 0, "Calibrate");
        return false;
    }
    app.alert("Not understood: " + s, 1, 0, "Calibrate");
    return false;
  } catch (e) { AL_fail("Calibrate", e); return false; }
}

function AL_removeLabels(doc) {
    try {
        doc = AL_doc(doc);
        if (!doc) { app.alert("Open a PDF first.", 1, 0, "Area Labels"); return; }
        var n = 0, p, k;
        for (p = 0; p < doc.numPages; p++) {
            var old = AL_existingLabels(doc, p);
            for (k in old) { old[k].destroy(); n++; }
        }
        app.alert("Removed " + n + " area label(s).", 3, 0, "Area Labels");
    } catch (e) { AL_fail("Remove Area Labels", e); }
}

/* ---------- UI ---------- */

(function () {
    var en = "event.rc = (event.target != null);";
    var btns = [
        ["AL_btnPage",  "Label Areas",        "AL_run(event.target, false);", "Label every area/polygon on this page"],
        ["AL_btnPages", "Label Pages...",     "AL_runPages(event.target);",   "Label areas on the pages you choose (e.g. 4, 6-12)"],
        ["AL_btnAll",   "Label Areas (All)",  "AL_run(event.target, true);",  "Label every area/polygon in the document"],
        ["AL_btnScale", "Calibrate",          "AL_setScale(event.target);",   "Set drawing scale for areas drawn on an uncalibrated page"],
        ["AL_btnDel",   "Remove Area Labels", "AL_removeLabels(event.target);", "Delete labels made by this tool"]
    ], i;
    for (i = 0; i < btns.length; i++) {
        try {
            app.addToolButton({ cName: btns[i][0], cLabel: btns[i][1], cExec: btns[i][2],
                                cEnable: en, cTooltext: btns[i][3], nPos: -1 });
        } catch (e) {}
    }
    try { app.addSubMenu({ cName: "AL_menu", cUser: "Area Labels", cParent: "Tools" }); } catch (e) {}
    for (i = 0; i < btns.length; i++) {
        try {
            app.addMenuItem({ cName: btns[i][0] + "_m", cUser: btns[i][1], cParent: "AL_menu",
                              cExec: btns[i][2], cEnable: en });
        } catch (e) {}
    }
})();
