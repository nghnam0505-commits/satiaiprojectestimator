"""Đọc bản vẽ CAD (DXF; DWG khi máy chủ có công cụ chuyển đổi) để lấy số liệu tham khảo cho BOQ.

Chỉ đọc không gian mô hình (Model space). Kết quả là số đo HÌNH HỌC trên bản vẽ:
- số lượng block (INSERT) theo tên block và layer,
- tổng chiều dài đường (LINE, LWPOLYLINE, POLYLINE, ARC, SPLINE) theo layer,
- diện tích polyline kín theo layer,
- chữ (TEXT/MTEXT) và kích thước (DIMENSION).

Số liệu này KHÔNG phải khối lượng chính thức: người dùng phải chọn, kiểm tra và xác nhận trước khi đưa vào BOQ
(ví dụ chiều dài trên mặt bằng chưa gồm đoạn đi đứng, hao hụt, đoạn nằm trong block).
"""

from __future__ import annotations

import io
import itertools
import math
import os
import shutil
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path

import ezdxf
from ezdxf import recover
from ezdxf.math import area as poly_area

MAX_TEXTS = 2000
MAX_DIMENSIONS = 1000
FLATTEN_DISTANCE = 0.01  # sai số khi xấp xỉ cung/spline (đơn vị bản vẽ)
DWG_TIMEOUT_S = 180

# $INSUNITS → (tên, số mét trên 1 đơn vị). 0 = không xác định.
INSUNITS: dict[int, tuple[str, float]] = {
    1: ("inch", 0.0254),
    2: ("foot", 0.3048),
    4: ("mm", 0.001),
    5: ("cm", 0.01),
    6: ("m", 1.0),
    7: ("km", 1000.0),
    14: ("dm", 0.1),
}

LENGTH_TYPES = {"LINE", "LWPOLYLINE", "POLYLINE", "ARC", "SPLINE"}


def _r(v: float, nd: int = 4) -> float:
    return round(float(v), nd)


def _segment_length(e) -> float:
    t = e.dxftype()
    if t == "LINE":
        return (e.dxf.end - e.dxf.start).magnitude
    if t == "ARC":
        span = (e.dxf.end_angle - e.dxf.start_angle) % 360.0
        if span == 0:
            span = 360.0
        return e.dxf.radius * math.radians(span)
    return 0.0


def _polyline_length(e) -> float:
    total = 0.0
    for v in e.virtual_entities():  # cung (bulge) được tách thành ARC
        total += _segment_length(v)
    return total


def _spline_length(e) -> float:
    pts = list(e.flattening(FLATTEN_DISTANCE))
    return sum((b - a).magnitude for a, b in itertools.pairwise(pts))


def _is_closed_polyline(e) -> bool:
    t = e.dxftype()
    if t == "LWPOLYLINE":
        return bool(e.closed)
    if t == "POLYLINE":
        return bool(e.is_closed) and (e.is_2d_polyline or e.is_3d_polyline)
    return False


def _polyline_area(e) -> float:
    from ezdxf import path as ezpath

    pts = list(ezpath.make_path(e).flattening(FLATTEN_DISTANCE))
    if len(pts) < 3:
        return 0.0
    return abs(poly_area(pts))


def _plain_mtext(e) -> str:
    try:
        return e.plain_text()
    except Exception:  # noqa: BLE001 – MTEXT lỗi định dạng vẫn trả chữ thô
        return e.text


def analyze_doc(doc, file_name: str = "", recovered_issues: int = 0) -> dict:
    msp = doc.modelspace()
    ins = int(doc.header.get("$INSUNITS", 0) or 0)
    unit_name, to_m = INSUNITS.get(ins, (None, None))
    warnings: list[str] = []
    if to_m is None:
        warnings.append(
            "Bản vẽ không ghi đơn vị ($INSUNITS) – chiều dài/diện tích chỉ có theo đơn vị bản vẽ; "
            "cần người dùng xác nhận đơn vị trước khi đưa vào BOQ"
        )
    if recovered_issues:
        warnings.append(f"File DXF có {recovered_issues} lỗi cấu trúc đã được tự sửa khi đọc – nên kiểm tra lại bản vẽ gốc")

    layer_counts: dict[str, int] = defaultdict(int)
    blocks: dict[tuple[str, str], int] = defaultdict(int)
    lengths: dict[str, dict] = {}
    areas: dict[str, dict] = {}
    texts: list[dict] = []
    dims: list[dict] = []
    skipped: dict[str, int] = defaultdict(int)
    text_total = 0
    dim_total = 0

    def length_row(layer: str) -> dict:
        return lengths.setdefault(layer, {"layer": layer, "entityCount": 0, "length": 0.0, "byType": defaultdict(float)})

    for e in msp:
        t = e.dxftype()
        layer = e.dxf.get("layer", "0") or "0"
        layer_counts[layer] += 1
        try:
            if t == "INSERT":
                blocks[(e.dxf.name, layer)] += 1
            elif t in LENGTH_TYPES:
                if t == "POLYLINE" and not (e.is_2d_polyline or e.is_3d_polyline):
                    skipped["POLYLINE (lưới/mặt)"] += 1
                    continue
                if t in ("LINE", "ARC"):
                    ln = _segment_length(e)
                elif t == "SPLINE":
                    ln = _spline_length(e)
                else:
                    ln = _polyline_length(e)
                row = length_row(layer)
                row["entityCount"] += 1
                row["length"] += ln
                row["byType"][t] += ln
                if t in ("LWPOLYLINE", "POLYLINE") and _is_closed_polyline(e):
                    a = areas.setdefault(layer, {"layer": layer, "count": 0, "area": 0.0})
                    a["count"] += 1
                    a["area"] += _polyline_area(e)
            elif t in ("TEXT", "MTEXT"):
                text_total += 1
                if len(texts) < MAX_TEXTS:
                    raw = e.dxf.text if t == "TEXT" else _plain_mtext(e)
                    txt = " ".join(str(raw).split())
                    if txt:
                        p = e.dxf.insert
                        texts.append({"text": txt[:500], "layer": layer, "type": t, "x": _r(p.x, 2), "y": _r(p.y, 2)})
            elif t == "DIMENSION":
                dim_total += 1
                if len(dims) < MAX_DIMENSIONS:
                    try:
                        m = e.get_measurement()
                        meas = _r(m if isinstance(m, (int, float)) else m.magnitude)
                    except Exception:  # noqa: BLE001
                        meas = None
                    override = e.dxf.get("text", "") or ""
                    label = "" if override in ("", "<>") else " ".join(override.replace("<>", "").split())
                    dims.append({"layer": layer, "measurement": meas, "textOverride": label or None, "dimType": int(e.dimtype) & 0x0F})
            else:
                skipped[t] += 1
        except Exception:  # noqa: BLE001 – một đối tượng hỏng không làm hỏng cả bản vẽ
            skipped[f"{t} (lỗi đọc)"] += 1

    layers = []
    for layer in doc.layers:
        name = layer.dxf.name
        layers.append({
            "name": name,
            "color": int(layer.dxf.get("color", 7)),
            "isOff": bool(layer.is_off()),
            "isFrozen": bool(layer.is_frozen()),
            "entityCount": layer_counts.get(name, 0),
        })
    known = {l["name"] for l in layers}
    for name, cnt in layer_counts.items():
        if name not in known:
            layers.append({"name": name, "color": 7, "isOff": False, "isFrozen": False, "entityCount": cnt})
    layers.sort(key=lambda l: l["name"].lower())

    def meters(v: float, power: int = 1):
        return None if to_m is None else _r(v * (to_m ** power))

    length_rows = []
    for row in sorted(lengths.values(), key=lambda r: r["layer"].lower()):
        length_rows.append({
            "layer": row["layer"],
            "entityCount": row["entityCount"],
            "length": _r(row["length"]),
            "lengthM": meters(row["length"]),
            "byType": {k: _r(v) for k, v in sorted(row["byType"].items())},
        })
    area_rows = [
        {"layer": a["layer"], "count": a["count"], "area": _r(a["area"]), "areaM2": meters(a["area"], 2)}
        for a in sorted(areas.values(), key=lambda r: r["layer"].lower())
    ]
    block_rows = [
        {"block": b, "layer": l, "count": c}
        for (b, l), c in sorted(blocks.items(), key=lambda kv: (kv[0][0].lower(), kv[0][1].lower()))
    ]
    if block_rows:
        warnings.append("Đường và chữ nằm BÊN TRONG block không được cộng vào chiều dài/chữ – chỉ đếm số block")
    if text_total > len(texts):
        warnings.append(f"Chỉ liệt kê {len(texts)}/{text_total} đối tượng chữ")
    if dim_total > len(dims):
        warnings.append(f"Chỉ liệt kê {len(dims)}/{dim_total} kích thước")

    return {
        "fileName": file_name,
        "dxfVersion": doc.dxfversion,
        "units": {"insunits": ins, "name": unit_name, "toMeter": to_m},
        "modelSpaceEntities": sum(layer_counts.values()),
        "layers": layers,
        "blocks": block_rows,
        "lengths": length_rows,
        "areas": area_rows,
        "texts": texts,
        "textTotal": text_total,
        "dimensions": dims,
        "dimensionTotal": dim_total,
        "skipped": dict(sorted(skipped.items())),
        "warnings": warnings,
    }


def analyze_dxf(content: bytes, file_name: str = "") -> dict:
    if not content.strip():
        raise ValueError("File DXF rỗng")
    try:
        doc, auditor = recover.read(io.BytesIO(content))
    except ezdxf.DXFStructureError as exc:
        raise ValueError(f"File không phải DXF hợp lệ: {exc}") from exc
    except Exception as exc:
        raise ValueError(f"Không đọc được file DXF: {exc}") from exc
    # recover tự sửa phần lớn lỗi cấu trúc; chỉ báo số lỗi không sửa được để người dùng biết
    return analyze_doc(doc, file_name, len(auditor.errors))


# ─────────────────────────── DWG ───────────────────────────


def dwg_converter() -> tuple[str, str] | None:
    """Tìm công cụ chuyển DWG → DXF trên máy chủ: LibreDWG `dwg2dxf` hoặc ODA File Converter.

    Có thể chỉ định đường dẫn qua biến môi trường SATI_DWG2DXF hoặc SATI_ODA_CONVERTER.
    """
    env = os.environ.get("SATI_DWG2DXF")
    if env and shutil.which(env):
        return ("dwg2dxf", shutil.which(env) or env)
    env = os.environ.get("SATI_ODA_CONVERTER")
    if env and shutil.which(env):
        return ("oda", shutil.which(env) or env)
    exe = shutil.which("dwg2dxf")
    if exe:
        return ("dwg2dxf", exe)
    exe = shutil.which("ODAFileConverter")
    if exe:
        return ("oda", exe)
    return None


def dwg_available() -> bool:
    return dwg_converter() is not None


def convert_dwg(content: bytes) -> bytes:
    conv = dwg_converter()
    if conv is None:
        raise RuntimeError(
            "Máy chủ chưa có công cụ chuyển DWG → DXF (LibreDWG dwg2dxf hoặc ODA File Converter). "
            "Hãy lưu bản vẽ thành DXF từ phần mềm CAD rồi tải lên."
        )
    if not content.strip():
        raise ValueError("File DWG rỗng")
    kind, exe = conv
    with tempfile.TemporaryDirectory(prefix="sati-dwg-") as tmp:
        src_dir = Path(tmp, "in")
        out_dir = Path(tmp, "out")
        src_dir.mkdir()
        out_dir.mkdir()
        src = src_dir / "drawing.dwg"
        src.write_bytes(content)
        if kind == "dwg2dxf":
            out = out_dir / "drawing.dxf"
            cmd = [exe, "-y", "-o", str(out), str(src)]
        else:
            out = out_dir / "drawing.dxf"
            cmd = [exe, str(src_dir), str(out_dir), "ACAD2018", "DXF", "0", "1", "*.DWG"]
        try:
            proc = subprocess.run(cmd, capture_output=True, timeout=DWG_TIMEOUT_S, check=False)
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError("Chuyển đổi DWG quá thời gian cho phép") from exc
        if not out.exists():
            found = list(out_dir.glob("*.dxf")) + list(out_dir.glob("*.DXF"))
            if not found:
                msg = proc.stderr.decode(errors="replace")[:300] if proc.stderr else ""
                raise ValueError(f"Không chuyển được file DWG sang DXF{(': ' + msg) if msg else ''}")
            out = found[0]
        return out.read_bytes()


def analyze_dwg(content: bytes, file_name: str = "") -> dict:
    dxf = convert_dwg(content)
    result = analyze_dxf(dxf, file_name)
    kind = (dwg_converter() or ("?", ""))[0]
    result["convertedFrom"] = "DWG"
    result["converter"] = "LibreDWG dwg2dxf" if kind == "dwg2dxf" else "ODA File Converter"
    result["warnings"].insert(0, "Bản vẽ DWG đã được chuyển sang DXF tự động – đối tượng đặc thù (proxy, AEC) có thể bị mất")
    return result
