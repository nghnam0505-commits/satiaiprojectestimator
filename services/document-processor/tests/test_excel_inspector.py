import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.excel_inspector import inspect_workbook, norm
from app.main import app

FIXTURE = Path(__file__).parent / "fixtures" / "boq_sample.xlsx"
client = TestClient(app)


def _sheet(report, name):
    return next(s for s in report["sheets"] if s["name"] == name)


def test_norm_bo_dau():
    assert norm("  Đơn   GIÁ ") == "don gia"
    assert norm("Thành  tiền") == "thanh tien"


def test_nhan_dien_tieu_de_hai_tang_va_loai_gia():
    rep = inspect_workbook(FIXTURE.read_bytes(), "boq_sample.xlsx")
    s = _sheet(rep, "Bao gia")
    assert s["header_row"] == 3
    assert s["group_header_row"] == 1
    cols = {c["column"]: c for c in s["columns"]}
    assert cols["A"]["suggested_role"] == "line_no"
    assert cols["B"]["suggested_role"] == "description"
    assert cols["D"]["suggested_role"] == "unit"
    assert cols["E"]["suggested_role"] == "quantity"
    assert cols["H"]["suggested_role"] == "unit_price" and cols["H"]["price_type"] == "purchase"
    assert cols["K"]["price_type"] == "market"
    assert "KHÔNG phải giá nhập" in cols["K"]["price_type_label"]
    # Cột F (đơn giá không có nhóm) không được tự gán loại giá
    assert cols["F"]["price_type"] is None and cols["F"]["confidence"] < 0.9
    assert all(c["needs_confirmation"] for c in s["columns"])


def test_phat_hien_ref_va_dong_tong():
    rep = inspect_workbook(FIXTURE.read_bytes())
    s = _sheet(rep, "Bao gia")
    kinds = {(i["cell"], i["kind"]) for i in s["issues"]}
    assert ("F7", "broken_reference") in kinds
    assert s["item_rows"] == 3
    assert s["continuation_rows"] == 1
    assert s["total_rows"] and s["total_rows"][0]["row"] == 9
    assert s["formula_cells"] > 0
    # File tạo bằng openpyxl chưa có giá trị tính sẵn → phải cảnh báo
    assert s["formulas_without_cached_value"] > 0
    assert any("chưa có giá trị tính sẵn" in w for w in s["warnings"])


def test_nhieu_sheet_khac_cau_truc():
    rep = inspect_workbook(FIXTURE.read_bytes())
    assert rep["sheetCount"] == 2
    assert rep["distinctHeaderLayouts"] == 2
    s2 = _sheet(rep, "Gia ban")
    types = {c["column"]: c["price_type"] for c in s2["columns"]}
    assert types["F"] == "selling"
    assert types["H"] == "awarded_bid"


def test_so_thuc_tra_ve_dang_chuoi():
    rep = inspect_workbook(FIXTURE.read_bytes())
    s = _sheet(rep, "Bao gia")
    row4 = next(r for r in s["sample_rows"] if r["row"] == 4)
    assert row4["cells"]["E"]["value"] == 3850
    assert row4["cells"]["G"]["formula"] == "=E4*F4"


def test_api_health_va_inspect():
    assert client.get("/health").json()["status"] == "ok"
    r = client.post("/excel/inspect", files={"file": ("boq_sample.xlsx", FIXTURE.read_bytes())})
    assert r.status_code == 200
    assert r.json()["sheetCount"] == 2


def test_api_tu_choi_file_sai():
    r = client.post("/excel/inspect", files={"file": ("a.pdf", b"%PDF")})
    assert r.status_code == 400
    r = client.post("/excel/inspect", files={"file": ("a.xlsx", b"not excel")})
    assert r.status_code == 400
    assert "Không đọc được" in r.json()["detail"]


SAMPLE = os.environ.get("SATI_SAMPLE_XLSX")


@pytest.mark.skipif(not SAMPLE or not Path(SAMPLE).exists(), reason="Đặt SATI_SAMPLE_XLSX để kiểm thử với file mẫu SatiGroup")
def test_file_mau_satigroup():
    rep = inspect_workbook(Path(SAMPLE).read_bytes(), Path(SAMPLE).name)
    names = [s["name"] for s in rep["sheets"]]
    assert names == ["21.10", "Fix-22.8 (2)", "21.10 (2)", "21.10 (3)"]
    assert rep["distinctHeaderLayouts"] >= 2
    for s in rep["sheets"]:
        assert s["header_row"] == 3
        assert s["group_header_row"] == 1
    refs = [i for s in rep["sheets"] for i in s["issues"] if i["kind"] == "broken_reference"]
    assert refs, "File mẫu có công thức #REF! – phải phát hiện được"
    s1 = _sheet(rep, "21.10")
    cols = {c["column"]: c for c in s1["columns"]}
    assert cols["H"]["price_type"] == "purchase"
    assert cols["K"]["price_type"] == "market"
    s4 = _sheet(rep, "21.10 (3)")
    cols4 = {c["column"]: c for c in s4["columns"]}
    assert cols4["F"]["price_type"] == "selling"
    assert cols4["J"]["price_type"] == "awarded_bid"
