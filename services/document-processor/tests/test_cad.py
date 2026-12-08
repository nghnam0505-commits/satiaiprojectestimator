import stat
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.cad_reader import analyze_dxf, dwg_available
from app.main import app

from .make_dxf_fixture import build

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "cad_sample.dxf"


def dxf_bytes(doc) -> bytes:
    import io

    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")


def test_health_bao_dxf_dwg():
    caps = client.get("/health").json()["capabilities"]
    assert caps["dxf"] is True
    assert caps["dwg"] == dwg_available()


def test_phan_tich_dxf_mau():
    r = analyze_dxf(dxf_bytes(build()), "mau.dxf")
    assert r["units"] == {"insunits": 4, "name": "mm", "toMeter": 0.001}
    blocks = {(b["block"], b["layer"]): b["count"] for b in r["blocks"]}
    assert blocks == {("O_CAM", "E_DIEN"): 3, ("DEN_LED", "E_DIEN"): 2}
    lengths = {l["layer"]: l for l in r["lengths"]}
    assert lengths["TUONG"]["lengthM"] == 7.0 and lengths["TUONG"]["entityCount"] == 2
    assert lengths["PHONG"]["lengthM"] == 18.0  # chu vi polyline kín
    assert lengths["ONG_NUOC"]["lengthM"] == pytest.approx(1.5708, abs=1e-4)
    assert r["areas"] == [{"layer": "PHONG", "count": 1, "area": 20000000.0, "areaM2": 20.0}]
    assert [t["text"] for t in r["texts"]] == ["PHÒNG KHÁCH", "Ghi chú: ổ cắm cao 300"]
    assert r["dimensions"][0]["measurement"] == 3000.0
    names = {l["name"]: l["entityCount"] for l in r["layers"]}
    assert names["E_DIEN"] == 5 and names["TUONG"] == 2
    assert any("BÊN TRONG block" in w for w in r["warnings"])


def test_polyline_co_cung_va_khong_don_vi():
    import ezdxf

    doc = ezdxf.new("R2010")
    doc.header["$INSUNITS"] = 0
    # nửa hình tròn: đoạn thẳng 2000 + cung bán kính 1000 (bulge = 1)
    doc.modelspace().add_lwpolyline([(0, 0, 0, 0, 1), (2000, 0, 0, 0, 0)], format="xyseb", close=True, dxfattribs={"layer": "A"})
    r = analyze_dxf(dxf_bytes(doc))
    row = r["lengths"][0]
    assert row["length"] == pytest.approx(2000 + 3.14159265 * 1000, rel=1e-6)
    assert row["lengthM"] is None
    assert r["areas"][0]["area"] == pytest.approx(3.14159265 * 1000**2 / 2, rel=1e-3)
    assert r["areas"][0]["areaM2"] is None
    assert any("không ghi đơn vị" in w for w in r["warnings"])


def test_endpoint_dxf():
    res = client.post("/cad/dxf", files={"file": ("ban-ve.dxf", FIXTURE.read_bytes(), "application/dxf")})
    assert res.status_code == 200
    assert res.json()["fileName"] == "ban-ve.dxf"
    assert len(res.json()["blocks"]) == 2


def test_endpoint_tu_choi_file_sai():
    assert client.post("/cad/dxf", files={"file": ("a.pdf", b"x", "application/pdf")}).status_code == 400
    res = client.post("/cad/dxf", files={"file": ("rac.dxf", b"day khong phai dxf", "application/dxf")})
    assert res.status_code == 400
    assert client.post("/cad/dxf", files={"file": ("rong.dxf", b"", "application/dxf")}).status_code == 400


def test_dwg_khi_khong_co_cong_cu(monkeypatch):
    monkeypatch.setenv("PATH", "/nonexistent")
    monkeypatch.delenv("SATI_DWG2DXF", raising=False)
    monkeypatch.delenv("SATI_ODA_CONVERTER", raising=False)
    res = client.post("/cad/dwg", files={"file": ("a.dwg", b"AC1032...", "application/acad")})
    assert res.status_code == 503
    assert "chưa có công cụ chuyển DWG" in res.json()["detail"]


def test_dwg_qua_cong_cu_chuyen_doi(monkeypatch, tmp_path):
    """Kiểm tra đường đi DWG → (công cụ) → DXF → phân tích bằng một công cụ giả lập có giao diện dwg2dxf.

    Không có file DWG thật / LibreDWG trong môi trường kiểm thử: công cụ giả chép file DXF mẫu ra đầu ra.
    """
    fake = tmp_path / "fake-dwg2dxf"
    fake.write_text(f'#!/bin/sh\n# dùng: -y -o OUT IN\ncp "{FIXTURE}" "$3"\n')
    fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("SATI_DWG2DXF", str(fake))
    res = client.post("/cad/dwg", files={"file": ("mat-bang.dwg", b"AC1032 gia lap", "application/acad")})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["convertedFrom"] == "DWG" and body["converter"] == "LibreDWG dwg2dxf"
    assert body["fileName"] == "mat-bang.dwg"
    assert len(body["blocks"]) == 2
    assert "chuyển sang DXF tự động" in body["warnings"][0]
