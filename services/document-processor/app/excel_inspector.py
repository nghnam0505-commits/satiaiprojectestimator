"""
Phân tích CẤU TRÚC file Excel BOQ/báo giá (không import dữ liệu, không gọi AI).

Mục tiêu (Phần 4.2, 18 Master Prompt):
- Đọc toàn bộ sheet, không giả định các sheet có cấu trúc giống nhau.
- Nhận diện dòng tiêu đề (kể cả tiêu đề 2 tầng: nhóm "GIÁ NHẬP" phía trên "Đơn giá").
- Gợi ý vai trò cột (mô tả, đơn vị, số lượng, đơn giá, thành tiền) và LOẠI GIÁ theo nhóm
  (giá nhập / giá bán / giá thị trường / giá đã thầu). Gợi ý luôn ở trạng thái chờ người dùng xác nhận.
- Phát hiện công thức lỗi (#REF!, #DIV/0!...) để không nhập lỗi thành giá trị tiền.
"""

from __future__ import annotations

import io
import re
import unicodedata
from dataclasses import asdict, dataclass, field
from typing import Any

import openpyxl
from openpyxl.cell.cell import Cell
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

EXCEL_ERRORS = ("#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!", "#SPILL!", "#CALC!")
MAX_SCAN_ROWS_FOR_HEADER = 30
SAMPLE_ROWS = 15


def norm(text: Any) -> str:
    """Chuẩn hóa để so khớp: bỏ dấu tiếng Việt, chữ thường, gộp khoảng trắng."""
    if text is None:
        return ""
    s = unicodedata.normalize("NFD", str(text))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.replace("đ", "d").replace("Đ", "D").lower()
    return re.sub(r"\s+", " ", s).strip()


# Từ khóa → vai trò cột. Thứ tự quan trọng: khớp cụ thể trước.
COLUMN_ROLE_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("line_no", re.compile(r"^(stt|tt|so tt|so thu tu)$")),
    ("description", re.compile(r"(mo ta|ten hang|ten vat tu|ten thiet bi|noi dung|hang muc|dien giai)")),
    ("origin", re.compile(r"(xuat xu|nguon goc|hang sx|hang san xuat)")),
    ("unit", re.compile(r"^(dvt|don vi|don vi tinh|dv)$")),
    ("quantity", re.compile(r"(so luong|khoi luong|^sl$|^kl$)")),
    ("unit_price", re.compile(r"(don gia)")),
    ("amount", re.compile(r"(thanh tien|thanh  tien|gia tri|tong tien)")),
    ("brand", re.compile(r"(thuong hieu|hang$|nhan hieu)")),
    ("model", re.compile(r"(model|ma hieu|ma sp)")),
    ("note", re.compile(r"(ghi chu|tham chieu|link|nguon gia)")),
]

# Nhóm giá (dòng phía trên tiêu đề). Không bao giờ tự coi giá thị trường / giá đã thầu là giá vốn.
PRICE_GROUP_PATTERNS: list[tuple[str, re.Pattern[str], str]] = [
    ("purchase", re.compile(r"gia nhap"), "Giá nhập (ứng viên giá vốn – cần xác nhận)"),
    ("selling", re.compile(r"gia ban"), "Giá bán cho khách hàng"),
    ("market", re.compile(r"gia thi truong"), "Giá thị trường – chỉ tham khảo, KHÔNG phải giá nhập"),
    ("awarded_bid", re.compile(r"gia da thau|gia trung thau"), "Giá đã thầu – chỉ tham khảo, KHÔNG phải giá vốn"),
    ("original", re.compile(r"gia goc"), "Giá gốc – ý nghĩa chưa rõ, cần người dùng xác định"),
]

ROLE_LABELS_VI = {
    "line_no": "STT", "description": "Mô tả", "origin": "Xuất xứ", "unit": "Đơn vị", "quantity": "Số lượng",
    "unit_price": "Đơn giá", "amount": "Thành tiền", "brand": "Thương hiệu", "model": "Model", "note": "Ghi chú",
}

TOTAL_ROW_PATTERN = re.compile(r"^(tong cong|tong|cong|so tien bang chu|thue vat|vat|tong gia tri)")


@dataclass
class ColumnInfo:
    column: str
    index: int
    header: str
    group: str | None
    suggested_role: str | None
    price_type: str | None
    price_type_label: str | None
    confidence: float
    needs_confirmation: bool = True


@dataclass
class CellIssue:
    cell: str
    kind: str
    formula: str | None
    cached_value: Any
    message: str


@dataclass
class SheetReport:
    name: str
    dimensions: str
    max_row: int
    max_column: int
    merged_ranges: list[str]
    header_row: int | None
    group_header_row: int | None
    columns: list[ColumnInfo] = field(default_factory=list)
    data_start_row: int | None = None
    item_rows: int = 0
    continuation_rows: int = 0
    total_rows: list[dict[str, Any]] = field(default_factory=list)
    formula_cells: int = 0
    formulas_without_cached_value: int = 0
    issues: list[CellIssue] = field(default_factory=list)
    sample_rows: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def _merged_value(ws: Worksheet, row: int, col: int) -> Any:
    """Giá trị ô có tính đến vùng gộp (merged): lấy giá trị ô góc trên trái."""
    for rng in ws.merged_cells.ranges:
        if rng.min_row <= row <= rng.max_row and rng.min_col <= col <= rng.max_col:
            return ws.cell(rng.min_row, rng.min_col).value
    return ws.cell(row, col).value


def _match_role(text: str) -> str | None:
    t = norm(text)
    if not t:
        return None
    for role, pat in COLUMN_ROLE_PATTERNS:
        if pat.search(t):
            return role
    return None


def _match_price_group(text: str) -> tuple[str, str] | None:
    t = norm(text)
    for key, pat, label in PRICE_GROUP_PATTERNS:
        if pat.search(t):
            return key, label
    return None


def _find_header_row(ws: Worksheet) -> int | None:
    best_row, best_score = None, 0
    for r in range(1, min(ws.max_row, MAX_SCAN_ROWS_FOR_HEADER) + 1):
        roles = {_match_role(ws.cell(r, c).value) for c in range(1, ws.max_column + 1)}
        roles.discard(None)
        score = len(roles)
        if score > best_score:
            best_row, best_score = r, score
    return best_row if best_score >= 3 else None


def _is_formula(v: Any) -> bool:
    return isinstance(v, str) and v.startswith("=")


def _json_safe(v: Any) -> Any:
    if v is None or isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, float):
        # Trả dạng chuỗi để phía Node chuyển sang Decimal, tránh mất chính xác khi serialize
        return repr(v)
    return str(v)


def inspect_sheet(ws: Worksheet, ws_values: Worksheet) -> SheetReport:
    rep = SheetReport(
        name=ws.title,
        dimensions=ws.dimensions,
        max_row=ws.max_row,
        max_column=ws.max_column,
        merged_ranges=[str(r) for r in ws.merged_cells.ranges],
        header_row=None,
        group_header_row=None,
    )

    # 1. Quét toàn bộ ô: công thức, lỗi công thức
    for row in ws.iter_rows():
        for c in row:
            v = c.value
            if v is None:
                continue
            cached = ws_values[c.coordinate].value
            if _is_formula(v):
                rep.formula_cells += 1
                if cached is None:
                    rep.formulas_without_cached_value += 1
                if "#REF!" in v:
                    rep.issues.append(CellIssue(c.coordinate, "broken_reference", v, _json_safe(cached),
                                                "Công thức tham chiếu ô đã bị xóa (#REF!)"))
                    continue
            if isinstance(cached, str) and cached.strip() in EXCEL_ERRORS:
                rep.issues.append(CellIssue(c.coordinate, "error_value", v if _is_formula(v) else None, cached,
                                            f"Ô có giá trị lỗi {cached} – không được nhập thành số tiền"))

    if rep.formulas_without_cached_value:
        rep.warnings.append(
            f"{rep.formulas_without_cached_value} ô công thức chưa có giá trị tính sẵn (file chưa được Excel lưu lại). "
            "Hãy mở và lưu file bằng Excel trước khi import."
        )

    # 2. Tiêu đề
    header_row = _find_header_row(ws)
    if header_row is None:
        rep.warnings.append("Không nhận diện được dòng tiêu đề – cần chọn thủ công khi import.")
        return rep
    rep.header_row = header_row

    group_row = None
    for r in range(header_row - 1, max(0, header_row - 3), -1):
        if any(_match_price_group(_merged_value(ws, r, c)) for c in range(1, ws.max_column + 1)):
            group_row = r
            break
    rep.group_header_row = group_row

    for c in range(1, ws.max_column + 1):
        header = ws.cell(header_row, c).value
        if header is None or str(header).strip() == "":
            continue
        role = _match_role(header)
        group_text = _merged_value(ws, group_row, c) if group_row else None
        pg = _match_price_group(group_text) if group_text else None
        price_type, price_label = (pg if pg else (None, None))
        if role in ("unit_price", "amount", "quantity") and price_type is None and group_row:
            # Cột giá không có nhóm phía trên: thường là giá bán (bảng chào khách) nhưng PHẢI xác nhận.
            price_label = "Chưa rõ loại giá – cần người dùng xác định"
        confidence = 0.9 if role else 0.0
        if role in ("unit_price", "amount") and price_type in (None, "original"):
            confidence = 0.5
        rep.columns.append(ColumnInfo(
            column=get_column_letter(c), index=c, header=re.sub(r"\s+", " ", str(header)).strip(),
            group=str(group_text).strip() if group_text else None, suggested_role=role,
            price_type=price_type, price_type_label=price_label, confidence=confidence,
        ))

    roles = [col.suggested_role for col in rep.columns]
    for dup in {r for r in roles if r and roles.count(r) > 1}:
        rep.warnings.append(
            f"Có {roles.count(dup)} cột cùng vai trò '{ROLE_LABELS_VI.get(dup, dup)}' (nhiều bộ giá) – "
            "cần chọn cột đúng khi mapping."
        )

    # 3. Dòng dữ liệu
    col_by_role = {}
    for col in rep.columns:
        col_by_role.setdefault(col.suggested_role, col.index)
    desc_col = col_by_role.get("description", 2)
    no_col = col_by_role.get("line_no", 1)
    rep.data_start_row = header_row + 1
    blank_streak = 0
    for r in range(header_row + 1, ws.max_row + 1):
        line_no = ws_values.cell(r, no_col).value
        desc = ws_values.cell(r, desc_col).value
        first = norm(ws_values.cell(r, 1).value) or norm(desc)
        if TOTAL_ROW_PATTERN.match(first or ""):
            rep.total_rows.append({"row": r, "text": str(ws.cell(r, 1).value or desc)[:120]})
            continue
        if line_no is None and desc is None:
            blank_streak += 1
            if blank_streak >= 20:
                break
            continue
        blank_streak = 0
        if line_no is not None and str(line_no).strip() != "":
            rep.item_rows += 1
        elif desc is not None:
            rep.continuation_rows += 1
        if len(rep.sample_rows) < SAMPLE_ROWS:
            cells = {}
            for col in rep.columns:
                f: Cell = ws.cell(r, col.index)
                cached = ws_values.cell(r, col.index).value
                if f.value is None:
                    continue
                cells[col.column] = {
                    "value": _json_safe(cached),
                    "formula": f.value if _is_formula(f.value) else None,
                }
            rep.sample_rows.append({"row": r, "is_item": line_no is not None, "cells": cells})

    if rep.continuation_rows:
        rep.warnings.append(
            f"{rep.continuation_rows} dòng không có STT (mô tả kỹ thuật nhiều dòng hoặc hạng mục con) – "
            "cần quyết định gộp vào dòng phía trên hay nhập riêng."
        )
    return rep


def inspect_workbook(content: bytes, file_name: str = "") -> dict[str, Any]:
    if not content:
        raise ValueError("File rỗng")
    try:
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=False, read_only=False)
        wb_values = openpyxl.load_workbook(io.BytesIO(content), data_only=True, read_only=False)
    except Exception as exc:  # báo lỗi thân thiện cho mọi lỗi định dạng
        raise ValueError(f"Không đọc được file Excel (.xlsx): {exc}") from exc

    sheets = [inspect_sheet(ws, wb_values[ws.title]) for ws in wb.worksheets]
    headers = {s.name: tuple((c.header, c.group) for c in s.columns) for s in sheets}
    distinct_layouts = len(set(headers.values()))
    return {
        "fileName": file_name,
        "sheetCount": len(sheets),
        "distinctHeaderLayouts": distinct_layouts,
        "note": (
            "Các sheet có cấu trúc cột khác nhau – phải mapping riêng từng sheet."
            if distinct_layouts > 1
            else "Các sheet có cùng cấu trúc tiêu đề."
        ),
        "extractionMethod": "openpyxl (đọc công thức + giá trị tính sẵn), không dùng AI",
        "sheets": [asdict(s) for s in sheets],
    }
