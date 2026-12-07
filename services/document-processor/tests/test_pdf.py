import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.pdf_reader import pdf_text, render_page

client = TestClient(app)


def make_pdf(pages: list[str]) -> bytes:
    """PDF tối thiểu (font Helvetica chuẩn) – mỗi phần tử là chữ trên một trang; chuỗi rỗng = trang không có chữ."""
    objs: list[bytes] = []
    kids = []
    n_pages = len(pages)
    # 1: catalog, 2: pages, 3: font, sau đó mỗi trang 2 object (page, content)
    for i, text in enumerate(pages):
        page_id = 4 + i * 2
        kids.append(f"{page_id} 0 R")
    objs.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objs.append(f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {n_pages} >>".encode())
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    for i, text in enumerate(pages):
        content_id = 5 + i * 2
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>".encode())
        stream = f"BT /F1 14 Tf 72 760 Td ({text}) Tj ET".encode() if text else b""
        objs.append(b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream")
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for idx, body in enumerate(objs, start=1):
        offsets.append(out.tell())
        out.write(f"{idx} 0 obj\n".encode() + body + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets:
        out.write(f"{off:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return out.getvalue()


PDF = make_pdf(["BANG KHOI LUONG - 120 diem mang Cat6, 2 tu rack 42U", ""])


def test_doc_chu_tung_trang_va_nhan_trang_khong_co_chu():
    rep = pdf_text(PDF)
    assert rep["page_count"] == 2
    assert "120 diem mang Cat6" in rep["pages"][0]["text"]
    assert rep["pages"][0]["has_text"] is True
    assert rep["pages"][1]["has_text"] is False  # trang scan/bản vẽ → cần model vision
    assert rep["ocr"] is False


def test_chon_trang_va_trang_khong_ton_tai():
    assert [p["page"] for p in pdf_text(PDF, [2])["pages"]] == [2]
    with pytest.raises(ValueError):
        pdf_text(PDF, [3])


def test_render_trang_thanh_png_gioi_han_kich_thuoc():
    png = render_page(PDF, 1, dpi=200, max_px=800)
    img = Image.open(io.BytesIO(png))
    assert img.format == "PNG"
    assert max(img.size) <= 800
    with pytest.raises(ValueError):
        render_page(PDF, 5)


def test_api_pdf_text_render_va_loi():
    r = client.post("/pdf/text", files={"file": ("bv.pdf", PDF, "application/pdf")}, data={"pages": "1"})
    assert r.status_code == 200 and r.json()["pages"][0]["page"] == 1
    r = client.post("/pdf/render", files={"file": ("bv.pdf", PDF, "application/pdf")}, data={"page": "2"})
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"
    assert client.post("/pdf/text", files={"file": ("x.pdf", b"khong phai pdf", "application/pdf")}).status_code == 400
    assert client.post("/pdf/text", files={"file": ("x.txt", PDF, "text/plain")}).status_code == 400
