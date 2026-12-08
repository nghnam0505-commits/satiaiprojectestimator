"""OCR (nhận dạng chữ) cho trang PDF scan và ảnh bằng Tesseract (gọi chương trình `tesseract`, chạy cục bộ – không gửi ra ngoài).

Kết quả OCR có thể sai (đặc biệt số liệu, ký hiệu bản vẽ) → luôn trả kèm độ tin cậy để người dùng kiểm tra.
"""

from __future__ import annotations

import csv
import functools
import io
import shutil
import subprocess

from PIL import Image, UnidentifiedImageError

from .pdf_reader import page_count, render_page

MAX_OCR_PAGES = 20
OCR_DPI = 200
OCR_MAX_PX = 2800
TIMEOUT_S = 120
LOW_CONF = 60  # từ có độ tin cậy dưới ngưỡng này được đếm là “cần kiểm tra”


@functools.lru_cache(maxsize=1)
def available_langs() -> tuple[str, ...]:
    exe = shutil.which("tesseract")
    if not exe:
        return ()
    try:
        out = subprocess.run([exe, "--list-langs"], capture_output=True, text=True, timeout=20, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return ()
    return tuple(line.strip() for line in out.stdout.splitlines()[1:] if line.strip())


def ocr_available() -> bool:
    return bool(available_langs())


def _lang() -> str:
    langs = [l for l in ("vie", "eng") if l in available_langs()]
    if not langs:
        raise RuntimeError("Máy chủ chưa cài Tesseract OCR (cần gói tesseract-ocr, tesseract-ocr-vie)")
    return "+".join(langs)


def ocr_png(png: bytes) -> dict:
    """OCR một ảnh PNG → văn bản theo dòng + độ tin cậy trung bình (0–100)."""
    lang = _lang()
    try:
        proc = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", lang, "--psm", "3", "tsv"],
            input=png, capture_output=True, timeout=TIMEOUT_S, check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("OCR quá thời gian cho phép") from exc
    if proc.returncode != 0:
        raise RuntimeError(f"Tesseract lỗi: {proc.stderr.decode(errors='replace')[:300]}")
    rows = csv.DictReader(io.StringIO(proc.stdout.decode("utf-8", errors="replace")), delimiter="\t", quoting=csv.QUOTE_NONE)
    lines: dict[tuple[int, int, int], list[str]] = {}
    confs: list[float] = []
    low = 0
    for r in rows:
        if r.get("level") != "5":
            continue
        word = (r.get("text") or "").strip()
        try:
            conf = float(r.get("conf") or -1)
        except ValueError:
            conf = -1
        if not word or conf < 0:
            continue
        confs.append(conf)
        if conf < LOW_CONF:
            low += 1
        key = (int(r["block_num"]), int(r["par_num"]), int(r["line_num"]))
        lines.setdefault(key, []).append(word)
    text = "\n".join(" ".join(ws) for _, ws in sorted(lines.items()))
    return {
        "text": text,
        "chars": len(text),
        "words": len(confs),
        "low_confidence_words": low,
        "mean_confidence": round(sum(confs) / len(confs), 1) if confs else None,
        "lang": lang,
    }


def ocr_pdf(content: bytes, pages: list[int] | None = None) -> dict:
    total = page_count(content)
    wanted = pages or list(range(1, min(total, MAX_OCR_PAGES) + 1))
    if len(wanted) > MAX_OCR_PAGES:
        raise ValueError(f"OCR tối đa {MAX_OCR_PAGES} trang mỗi lần")
    out = []
    for no in wanted:
        if no < 1 or no > total:
            raise ValueError(f"Trang {no} không tồn tại (PDF có {total} trang)")
        r = ocr_png(render_page(content, no, OCR_DPI, OCR_MAX_PX))
        out.append({"page": no, **r})
    return {"page_count": total, "pages": out, "method": "tesseract-ocr", "ocr": True, "low_confidence_threshold": LOW_CONF}


def ocr_image(content: bytes) -> dict:
    """Ảnh JPG/PNG → chuẩn hóa PNG (thu nhỏ nếu quá lớn) → OCR."""
    try:
        img = Image.open(io.BytesIO(content))
        img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("Không đọc được ảnh (chỉ hỗ trợ JPG/PNG)") from exc
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    longest = max(img.size)
    if longest > OCR_MAX_PX:
        ratio = OCR_MAX_PX / longest
        img = img.resize((max(1, int(img.width * ratio)), max(1, int(img.height * ratio))))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return {**ocr_png(buf.getvalue()), "method": "tesseract-ocr", "ocr": True, "low_confidence_threshold": LOW_CONF}
