#!/usr/bin/env bash
# DWG <-> DXF and DWG/DXF -> PDF using AutoCAD's headless core console (accoreconsole.exe).
set -uo pipefail

usage() {
  cat <<'EOF'
usage: dwg-convert.sh <dxf|dwg|pdf> <file|folder>... [options]

  dxf   DWG -> DXF (2018, ASCII)
  dwg   DXF -> DWG (2018)
  pdf   DWG or DXF -> PDF

  -o, --out DIR    output folder (default: ./_converted)
  -r, --recursive  include subfolders of a folder input
  -f, --force      overwrite existing outputs (default: skip them)
  --timeout SEC    per-file limit (default: 300)
pdf only:
  --space MODE     auto (default): used paper layouts, else model
                   model | layouts | all
  --paper SIZE     A0 A1 (default) A2 A3 A4
  --color          plot in colour (default: monochrome)
  --png            also write one PNG preview per page
  --dpi N          PNG resolution (default: 100)

stdout: files written. stderr: progress, warnings, errors.
exit: 0 all ok, 1 at least one file failed, 2 bad usage or missing AutoCAD.
EOF
}
die() { echo "dwg-convert: $*" >&2; exit 2; }

[ $# -ge 1 ] || { usage >&2; exit 2; }
case $1 in -h|--help) usage; exit 0 ;; dxf|dwg|pdf) mode=$1 ;; *) die "unknown command '$1' (see --help)" ;; esac
shift

out=_converted recursive=0 force=0 limit=300 space=auto paper=A1 color=nil png=0 dpi=100
inputs=()
while [ $# -gt 0 ]; do
  case $1 in
    -o|--out|--timeout|--space|--paper|--dpi) [ $# -ge 2 ] || die "$1 needs a value" ;;
  esac
  case $1 in
    -o|--out) out=$2; shift ;;
    -r|--recursive) recursive=1 ;;
    -f|--force) force=1 ;;
    --timeout) limit=$2; shift ;;
    --space) space=$2; shift ;;
    --paper) paper=${2^^}; shift ;;
    --color) color=T ;;
    --png) png=1 ;;
    --dpi) dpi=$2; png=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) die "unknown option $1" ;;
    *) inputs+=("$1") ;;
  esac
  shift
done
[ ${#inputs[@]} -gt 0 ] || die "no input given"
case $space in auto|model|layouts|all) ;; *) die "--space must be auto, model, layouts or all" ;; esac
case $paper in
  A0) media="ISO full bleed A0 (841.00 x 1189.00 MM)" ;;
  A1) media="ISO full bleed A1 (841.00 x 594.00 MM)" ;;
  A2) media="ISO full bleed A2 (594.00 x 420.00 MM)" ;;
  A3) media="ISO full bleed A3 (420.00 x 297.00 MM)" ;;
  A4) media="ISO full bleed A4 (297.00 x 210.00 MM)" ;;
  *) die "--paper must be A0, A1, A2, A3 or A4" ;;
esac

# Newest installed core console unless ACCORECONSOLE points at one.
acc=${ACCORECONSOLE:-}
if [ -z "$acc" ]; then
  for c in "/c/Program Files/Autodesk/"*/accoreconsole.exe; do [ -f "$c" ] && acc=$c; done
fi
[ -f "$acc" ] || die "accoreconsole.exe not found (needs AutoCAD or AutoCAD LT 2024+; set ACCORECONSOLE)"
python=${PYTHON:-python}
if [ "$mode" = pdf ]; then
  "$python" -c 'import pymupdf' 2>/dev/null || die "pdf needs Python with pymupdf (pip install pymupdf)"
fi

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d) || die "cannot create a temp folder"
trap 'rm -rf "$work"' EXIT
export MSYS2_ARG_CONV_EXCL='*'   # stop Git Bash rewriting /i /s /l into paths

# Expand folders into (file, output-relative-name) pairs.
files=() rels=()
add() { files+=("$1"); rels+=("$2"); }
case $mode in dxf) exts=(dwg) ;; dwg) exts=(dxf) ;; pdf) exts=(dwg dxf) ;; esac
for in in "${inputs[@]}"; do
  in=$(cygpath -u "$in")
  if [ -d "$in" ]; then
    in=${in%/}
    depth=(-maxdepth 1); [ $recursive = 1 ] && depth=()
    for e in "${exts[@]}"; do
      while IFS= read -r -d '' f; do rel=${f#"$in"/}; add "$f" "${rel%.*}"; done \
        < <(find "$in" "${depth[@]}" -type f -iname "*.$e" ! -path '*/_converted/*' -print0 | sort -z)
    done
  elif [ -f "$in" ]; then
    e=${in##*.}; e=${e,,}
    [[ " ${exts[*]} " == *" $e "* ]] || die "'$in' is not a ${exts[*]} file"
    base=${in##*/}; add "$in" "${base%.*}"
  else
    die "no such file or folder: $in"
  fi
done
[ ${#files[@]} -gt 0 ] || die "nothing to convert"

decode() { iconv -f UTF-16LE -t UTF-8 "$1" 2>/dev/null | tr -d '\r\b\000'; }

# Copy the files a plot reported missing from beside the source into the staging folder.
# Succeeds only if something new was copied, meaning another pass is worthwhile.
fetch_refs() { # srcdir stagedir log
  local path from to got=1
  while IFS= read -r path; do
    path=${path//\\//}
    case $path in
      [A-Za-z]:*|/*) from="$1/${path##*/}" to="$2/${path##*/}" ;;
      *) from="$1/$path" to="$2/$path"
         [ -f "$from" ] || from="$1/${path##*/}" ;;
    esac
    [ -f "$from" ] && [ ! -e "$to" ] || continue
    mkdir -p "$(dirname "$to")" && cp "$from" "$to" && got=0
  done < <(sed -n 's/^@@XREF .* -> //p' <<<"$3")
  return $got
}

convert() { # source destination jobdir
  local src=$1 dest=$2 job=$3 wjob log rc ext srcdir stage copy pass
  # AutoCAD only ever opens a copy, so lock, recovery and log files stay out of the
  # source folder. The depth leaves room for xref paths such as ../../x.dwg.
  stage="$job/s/1/2/3"
  mkdir -p "$job/pages" "$stage"
  wjob=$(cygpath -ma "$job")
  ext=${src##*.}
  if [ "${ext,,}" = dwg ]; then
    [ "$(head -c 4 "$src")" = AC10 ] || { echo "  not a readable DWG (bad file header)" >&2; return 1; }
  fi
  srcdir=$(dirname "$src") copy="$stage/${src##*/}"
  cp "$src" "$copy" && chmod u+w "$copy" || { echo "  cannot copy the source" >&2; return 1; }
  find "$srcdir" -maxdepth 1 -type f -iname '*.shx' -exec cp -t "$stage" {} +
  {
    printf 'FILEDIA\n0\n'
    case $mode in
      dxf) printf '(command "_.DXFOUT" "%s/out.dxf" "_V" "2018" "16")\n' "$wjob" ;;
      dwg) printf '(command "_.SAVEAS" "2018" "%s/out.dwg")\n' "$wjob" ;;
      pdf) grep -v -e '^[[:space:]]*;' -e '^[[:space:]]*$' "$here/plot.lsp"
           printf '(setq dc:out "%s/pages" dc:paper "%s" dc:color %s dc:space "%s")\n(dc:run)\n' \
             "$wjob" "$media" "$color" "$space" ;;
    esac
    printf '_.QUIT\n_Y\n'
  } > "$job/run.scr"

  for pass in 1 2 3; do
    rm -f "$job/pages/"*
    timeout -k 10 "$limit" "$acc" /i "$(cygpath -wa "$copy")" /s "$(cygpath -wa "$job/run.scr")" /l en-US \
      < /dev/null > "$job/console.log" 2>&1
    rc=$?
    log=$(decode "$job/console.log")
    [ "$mode" = pdf ] && [ $rc = 0 ] && fetch_refs "$srcdir" "$stage" "$log" || break
  done

  grep -E '^@@XREF ' <<<"$log" | sed 's/^@@XREF /  warning: missing xref /' >&2
  grep -E '^Substituting ' <<<"$log" | sort -u | sed 's/^/  warning: /' >&2
  grep -E '^@@EMPTY ' <<<"$log" | sed 's/^@@EMPTY /  warning: nothing to plot in /' >&2

  if [ $rc = 124 ] || [ $rc = 137 ]; then
    echo "  timed out after ${limit}s" >&2
  elif [ "$mode" = pdf ]; then
    local want got
    want=$(grep -cE '^@@PAGE ' <<<"$log")
    got=$(find "$job/pages" -name 'page*.pdf' -size +0 | wc -l)
    if [ "$want" -gt 0 ] && [ "$got" -eq "$want" ]; then
      grep -E '^@@PAGE ' <<<"$log" | awk '{ n=$2-1000; $1=$2=""; sub(/^  /,""); print "  page " n ": " $0 }' >&2
      local args=(); [ $png = 1 ] && args=(--png "$dpi")
      "$python" -I "$(cygpath -ma "$here/pdf_tools.py")" "$wjob/pages" "$(cygpath -ma "$dest")" "${args[@]}" && return 0
    else
      echo "  plotted $got of $want page(s)" >&2
    fi
  elif [ -s "$job/out.$mode" ]; then
    mv -f "$job/out.$mode" "$dest" && { cygpath -ma "$dest"; return 0; }
  else
    echo "  AutoCAD produced no output" >&2
  fi
  echo "  --- last console lines ---" >&2
  grep -v '^$' <<<"$log" | tail -15 | sed 's/^/  | /' >&2
  return 1
}

declare -A claimed
failed=() n=0
for i in "${!files[@]}"; do
  src=${files[$i]} dest="$out/${rels[$i]}.$mode"
  n=$((n + 1))
  echo "[$n/${#files[@]}] $src" >&2
  key=${dest,,}
  if [ -n "${claimed[$key]:-}" ]; then
    echo "  failed: same output name as ${claimed[$key]} (use a different -o)" >&2
    failed+=("$src"); continue
  fi
  claimed[$key]=$src
  if [ -e "$dest" ] && [ $force = 0 ]; then
    echo "  exists, skipped (--force to redo)" >&2
    cygpath -ma "$dest"; continue
  fi
  mkdir -p "$(dirname "$dest")" || { failed+=("$src"); continue; }
  convert "$src" "$dest" "$work/$n" || failed+=("$src")
  rm -rf "$work/$n"
done

if [ ${#failed[@]} -gt 0 ]; then
  echo "${#failed[@]} of ${#files[@]} failed:" >&2
  printf '  %s\n' "${failed[@]}" >&2
  exit 1
fi
