"""
Đọc dữ liệu thô của một vùng dòng trong sheet Excel để phục vụ IMPORT (Phần 18).

Chỉ trích xuất – KHÔNG diễn giải nghiệp vụ. Việc mapping cột, kiểm tra lỗi và
chuyển đổi tiền tệ (Decimal) do API (Node) đảm nhiệm để có một nơi duy nhất áp dụng quy tắc.

Mỗi ô trả về:
- ``v``: giá trị tính sẵn (số trả dạng chuỗi để không mất chính xác),
- ``t``: kiểu: n (số), s (chuỗi), b (bool), d (ngày), e (lỗi Excel như #REF!),
- ``f``: công thức gốc nếu có.
"""

from __future__ import annotations

import datetime as dt
import io
from typing import Any

import openpyxl
from openpyxl.utils import column_index_from_string, get_column_letter

from .excel_inspector import EXCEL_ERRORS

MAX_ROWS = 10000


def _cell(value: Any, formula: Any) -> dict[str, Any] | None:
    f = formula if isinstance(formula, str) and formula.startswith("=") else None
    if value is None and f is None:
        return None
    out: dict[str, Any] = {"f": f}
    if f is not None and "#REF!" in f:
        out.update(v=value if isinstance(value, str) else None, t="e", err="#REF!")
        return out
    if value is None:
        out.update(v=None, t="s")  # công thức chưa có giá trị tính sẵn
        out["noCache"] = True
    elif isinstance(value, bool):
        out.update(v=value, t="b")
    elif isinstance(value, int):
        out.update(v=str(value), t="n")
    elif isinstance(value, float):
        out.update(v=repr(value), t="n")
    elif isinstance(value, (dt.datetime, dt.date)):
        out.update(v=value.isoformat(), t="d")
    else:
        s = str(value)
        if s.strip() in EXCEL_ERRORS:
            out.update(v=s.strip(), t="e", err=s.strip())
        else:
            out.update(v=s, t="s")
    return out


def read_rows(
    content: bytes,
    sheet: str,
    start_row: int,
    end_row: int | None = None,
    columns: list[str] | None = None,
) -> dict[str, Any]:
    if not content:
        raise ValueError("File rỗng")
    if start_row < 1:
        raise ValueError("Dòng bắt đầu phải ≥ 1")
    try:
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=False)
        wbv = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    except Exception as exc:
        raise ValueError(f"Không đọc được file Excel (.xlsx): {exc}") from exc
    if sheet not in wb.sheetnames:
        raise ValueError(f"Không có sheet '{sheet}' trong file")
    ws, wsv = wb[sheet], wbv[sheet]
    last = min(end_row or ws.max_row, ws.max_row)
    if end_row is not None and end_row < start_row:
        raise ValueError("Dòng kết thúc phải ≥ dòng bắt đầu")
    if last - start_row + 1 > MAX_ROWS:
        raise ValueError(f"Vùng dữ liệu quá lớn (> {MAX_ROWS} dòng) – hãy giới hạn dòng kết thúc")
    if columns:
        try:
            col_idx = [column_index_from_string(c) for c in columns]
        except ValueError as exc:
            raise ValueError(f"Tên cột không hợp lệ: {exc}") from exc
    else:
        col_idx = list(range(1, ws.max_column + 1))

    rows = []
    for r in range(start_row, last + 1):
        cells = {}
        for ci in col_idx:
            c = _cell(wsv.cell(r, ci).value, ws.cell(r, ci).value)
            if c is not None:
                cells[get_column_letter(ci)] = c
        rows.append({"row": r, "cells": cells})
    return {"sheet": sheet, "startRow": start_row, "endRow": last, "maxRow": ws.max_row, "rows": rows}
