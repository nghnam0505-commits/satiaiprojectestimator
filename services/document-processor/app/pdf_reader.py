"""Đọc PDF: văn bản từng trang (pypdf) và chuyển trang thành ảnh PNG (pypdfium2) để AI có vision phân tích.

Giới hạn: không OCR – trang scan (không có lớp chữ) được đánh dấu has_text = False để người dùng
chọn gửi ảnh trang cho model có vision thay vì gửi chữ.
"""

from __future__ import annotations

import io

import pypdfium2 as pdfium
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_PAGES_TEXT = 500
MIN_TEXT_CHARS = 20  # ít hơn ngưỡng này coi như trang không có lớp chữ (ảnh scan / bản vẽ)


def _reader(content: bytes) -> PdfReader:
    try:
        reader = PdfReader(io.BytesIO(content))
    except (PdfReadError, ValueError) as exc:
        raise ValueError(f"Không đọc được PDF: {exc}") from exc
    if reader.is_encrypted:
        try:
            if not reader.decrypt(""):
                raise ValueError("PDF có mật khẩu – hãy gỡ mật khẩu rồi tải lại")
        except Exception as exc:
            raise ValueError("PDF có mật khẩu – hãy gỡ mật khẩu rồi tải lại") from exc
    return reader


def pdf_text(content: bytes, pages: list[int] | None = None) -> dict:
    """Trả văn bản theo trang (đánh số từ 1). `pages` = chỉ lấy các trang được chọn."""
    reader = _reader(content)
    total = len(reader.pages)
    wanted = pages or list(range(1, min(total, MAX_PAGES_TEXT) + 1))
    out = []
    for no in wanted:
        if no < 1 or no > total:
            raise ValueError(f"Trang {no} không tồn tại (PDF có {total} trang)")
        page = reader.pages[no - 1]
        try:
            text = page.extract_text() or ""
        except Exception:  # noqa: BLE001 – trang lỗi cấu trúc: trả rỗng, không làm hỏng cả file
            text = ""
        text = "\n".join(line.rstrip() for line in text.splitlines()).strip()
        box = page.mediabox
        out.append({
            "page": no,
            "text": text,
            "chars": len(text),
            "has_text": len(text) >= MIN_TEXT_CHARS,
            "width_pt": float(box.width),
            "height_pt": float(box.height),
        })
    return {"page_count": total, "pages": out, "method": "pypdf-text-layer", "ocr": False}


def render_page(content: bytes, page: int, dpi: int = 110, max_px: int = 1600) -> bytes:
    """Chuyển một trang thành PNG; cạnh dài tối đa max_px để tiết kiệm token khi gửi AI."""
    if dpi < 36 or dpi > 300:
        raise ValueError("DPI phải trong khoảng 36–300")
    try:
        doc = pdfium.PdfDocument(content)
    except pdfium.PdfiumError as exc:
        raise ValueError(f"Không đọc được PDF: {exc}") from exc
    try:
        total = len(doc)
        if page < 1 or page > total:
            raise ValueError(f"Trang {page} không tồn tại (PDF có {total} trang)")
        pg = doc[page - 1]
        w, h = pg.get_size()
        scale = dpi / 72
        longest = max(w, h) * scale
        if longest > max_px:
            scale *= max_px / longest
        img = pg.render(scale=scale).to_pil()
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue()
    finally:
        doc.close()


def page_count(content: bytes) -> int:
    return len(_reader(content).pages)
