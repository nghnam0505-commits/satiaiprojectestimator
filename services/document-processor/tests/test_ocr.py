import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app.main import app
from app.ocr import ocr_available

from .test_pdf import make_pdf

client = TestClient(app)
needs_tesseract = pytest.mark.skipif(not ocr_available(), reason="Chưa cài Tesseract")


def text_png(lines: list[str]) -> bytes:
    img = Image.new("RGB", (1400, 140 + 110 * len(lines)), "white")
    d = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=64)
    for i, line in enumerate(lines):
        d.text((60, 60 + 110 * i), line, fill="black", font=font)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def image_pdf(png: bytes) -> bytes:
    """PDF scan: một trang chỉ có ảnh, không có lớp chữ."""
    buf = io.BytesIO()
    Image.open(io.BytesIO(png)).convert("RGB").save(buf, format="PDF", resolution=150)
    return buf.getvalue()


def test_health_bao_ocr():
    caps = client.get("/health").json()["capabilities"]
    assert caps["pdf_ocr"] == ocr_available()
    assert caps["image_ocr"] == ocr_available()


@needs_tesseract
def test_image_ocr_doc_duoc_chu_va_co_do_tin_cay():
    r = client.post("/image/ocr", files={"file": ("scan.png", text_png(["CABLE CAT6 3000 M", "RACK 42U"]), "image/png")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert "CAT6" in j["text"].upper() and "42U" in j["text"].upper()
    assert j["ocr"] is True and j["method"] == "tesseract-ocr"
    assert 0 < j["mean_confidence"] <= 100
    assert "vie" in j["lang"]


@needs_tesseract
def test_pdf_ocr_trang_scan():
    pdf = image_pdf(text_png(["BAN VE MAT BANG TANG 2"]))
    assert client.post("/pdf/text", files={"file": ("scan.pdf", pdf, "application/pdf")}).json()["pages"][0]["has_text"] is False
    r = client.post("/pdf/ocr", files={"file": ("scan.pdf", pdf, "application/pdf")}, data={"pages": "1"})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["page_count"] == 1 and j["pages"][0]["page"] == 1
    assert "TANG" in j["pages"][0]["text"].upper()


@needs_tesseract
def test_pdf_ocr_trang_khong_ton_tai():
    r = client.post("/pdf/ocr", files={"file": ("a.pdf", make_pdf(["Hello"]), "application/pdf")}, data={"pages": "3"})
    assert r.status_code == 400 and "không tồn tại" in r.json()["detail"]


def test_image_ocr_tu_choi_file_sai():
    assert client.post("/image/ocr", files={"file": ("a.gif", b"GIF89a", "image/gif")}).status_code == 400
    r = client.post("/image/ocr", files={"file": ("a.png", b"not an image", "image/png")})
    assert r.status_code in (400, 503)
