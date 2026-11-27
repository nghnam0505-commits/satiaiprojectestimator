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


if __name__ == "__main__":
    build(Path(sys.argv[1]))
