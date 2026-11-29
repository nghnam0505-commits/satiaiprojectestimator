"""Tạo file Excel mẫu tổng hợp (KHÔNG phải dữ liệu thật) mô phỏng cấu trúc bảng báo giá SatiGroup:
tiêu đề 2 tầng, nhiều bộ giá, mô tả nhiều dòng, công thức, lỗi #REF!/#DIV/0!, dòng tổng."""

import sys
from pathlib import Path

import openpyxl


def build(path: Path) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Bao gia"
    ws["H1"] = "GIÁ NHẬP"
    ws.merge_cells("H1:I1")
    ws["K1"] = "Giá thị trường"
    ws.merge_cells("K1:L1")
    ws["A2"] = "NỘI DUNG"
    ws.merge_cells("A2:G2")
    headers = ["Stt", "Mô tả chi tiết thiết bị", "Xuất xứ", "Đvt", "Số\nlượng", "Đơn giá", "Thành  tiền",
               "Đơn giá", "Thành  tiền", "Số\nlượng", "Đơn giá", "Thành  tiền"]
    for i, h in enumerate(headers, start=1):
        ws.cell(3, i, h)
    rows = [
        ("1", "Cáp mạng Cat6 (MẪU)", "Việt Nam", "Mét", 3850, 15000, "=E4*F4", "=10000*1.08", "=H4*E4", None, 14000, "=K4*E4"),
        (None, "Mô tả kỹ thuật dòng 2", None, None, None, None, None, None, None, None, None, None),
        ("2", "Switch 24 port (MẪU)", "Trung Quốc", "Cái", 2, 5000000, "=E6*F6", 3500000, "=H6*E6", None, None, "=K6*E6"),
        ("3", "Dòng lỗi (MẪU)", "Việt Nam", "Cái", 1, "=#REF!*2", "=E7*F7", 0, "=H7*E7", None, None, "=(F7-H7)/H7"),
    ]
    for r, vals in enumerate(rows, start=4):
        for c, v in enumerate(vals, start=1):
            if v is not None:
                ws.cell(r, c, v)
    ws["A9"] = "Tổng cộng (Đã bao gồm VAT):"
    ws["G9"] = "=SUM(G4:G7)"
    ws2 = wb.create_sheet("Gia ban")
    ws2["F1"] = "GIÁ BÁN"
    ws2["H1"] = "Giá đã thầu"
    for i, h in enumerate(["Stt", "Mô tả", "Đvt", "Số lượng", "", "Đơn giá", "Thành tiền", "Đơn giá", "Thành tiền"], 1):
        if h:
            ws2.cell(2, i, h)
    ws2.append(["1", "Hạng mục mẫu", "Bộ", 1, None, 100, "=D3*F3", 90, "=D3*H3"])
    wb.save(path)


def build_import(path: Path) -> None:
    """File MẪU (không phải dữ liệu thật) cho kiểm thử import: giá trị là số tĩnh để có sẵn giá trị,
    kèm 1 ô công thức #REF!, 1 ô lỗi dạng chữ, dòng nhóm 1 → 1.1/1.2, dòng mô tả tiếp nối, dòng tổng."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Bao gia"
    ws["F1"] = "GIÁ BÁN"
    ws["H1"] = "GIÁ NHẬP"
    ws["K1"] = "Giá thị trường"
    heads = ["Stt", "Mô tả chi tiết thiết bị", "Xuất xứ", "Đvt", "Số lượng", "Đơn giá", "Thành tiền", "Đơn giá",
             "Thành tiền", "Ghi chú", "Đơn giá"]
    for i, h in enumerate(heads, start=1):
        ws.cell(3, i, h)
    data = [
        ("1", "Hệ thống âm thanh (MẪU)", None, None, None, None, None, None, None, None, None),
        ("1.1", "Loa hộp 40W MẪU-540\nModel: MAU-540", "Trung Quốc", "Cái", 4, 1890000, 7560000, 1350000, 5400000, None, 4400000),
        (None, "Công suất: 40W", None, None, None, None, None, None, None, None, None),
        ("1.2", "Amply mixer 360W MẪU", "Trung Quốc", "Cái", 1, 7582680, 7582680, 5416200, 5416200, None, None),
        ("2", "Cáp mạng Cat6 MẪU", "Việt Nam", "mét", 100, 20000, 2000000, 15000, 1500000, None, None),
        ("3", "Thiết bị lỗi MẪU", "Việt Nam", "Cái", 1, 100, 100, "=#REF!*2", None, None, None),
        ("4", "Nhân công lắp đặt MẪU", "Việt Nam", "Hệ thống", 1, 8000000, 8000000, None, None, "#DIV/0!", None),
        ("5", "Thiết bị đơn vị lạ MẪU", "Việt Nam", "HT", 2, 500, 990, 300, 600, None, None),
    ]
    for r, vals in enumerate(data, start=4):
        for c, v in enumerate(vals, start=1):
            if v is not None:
                ws.cell(r, c, v)
    ws["A13"] = "Tổng cộng (Đã bao gồm VAT):"
    ws["G13"] = 25142780
    wb.save(path)


if __name__ == "__main__":
    build(Path(sys.argv[1]))
    if len(sys.argv) > 2:
        build_import(Path(sys.argv[2]))
