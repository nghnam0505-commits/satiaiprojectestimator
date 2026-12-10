"""Tạo bản vẽ DXF mẫu cho kiểm thử: `python -m tests.make_dxf_fixture` → tests/fixtures/cad_sample.dxf (+ cad_unitless.dxf).

Đơn vị mm. Số liệu đã biết trước:
- Layer TUONG: 2 LINE dài 3000 + 4000 mm  → 7 m
- Layer PHONG: 1 LWPOLYLINE kín 5000 × 4000 mm → chu vi 18 m, diện tích 20 m²
- Layer ONG_NUOC: 1 ARC bán kính 1000 mm, 90° → 1,5708 m
- Layer E_DIEN: 3 block O_CAM + 2 block DEN_LED
- Chữ: "PHÒNG KHÁCH" (TEXT), "Ghi chú: ổ cắm cao 300" (MTEXT)
- Kích thước thẳng 3000 mm
"""

from pathlib import Path

import ezdxf


def build(insunits: int = 4):
    doc = ezdxf.new("R2018", setup=True)
    doc.header["$INSUNITS"] = insunits  # 4 = mm, 0 = không ghi đơn vị
    for name in ("TUONG", "PHONG", "ONG_NUOC", "E_DIEN", "GHI_CHU", "KICH_THUOC"):
        doc.layers.add(name)
    for bname in ("O_CAM", "DEN_LED"):
        blk = doc.blocks.new(name=bname)
        blk.add_circle((0, 0), 50)
    msp = doc.modelspace()
    msp.add_line((0, 0), (3000, 0), dxfattribs={"layer": "TUONG"})
    msp.add_line((0, 0), (0, 4000), dxfattribs={"layer": "TUONG"})
    msp.add_lwpolyline([(0, 0), (5000, 0), (5000, 4000), (0, 4000)], close=True, dxfattribs={"layer": "PHONG"})
    msp.add_arc((0, 0), 1000, 0, 90, dxfattribs={"layer": "ONG_NUOC"})
    for x in (100, 200, 300):
        msp.add_blockref("O_CAM", (x, 100), dxfattribs={"layer": "E_DIEN"})
    for x in (500, 900):
        msp.add_blockref("DEN_LED", (x, 2000), dxfattribs={"layer": "E_DIEN"})
    msp.add_text("PHÒNG KHÁCH", dxfattribs={"layer": "GHI_CHU", "insert": (2000, 2000)})
    msp.add_mtext("Ghi chú: ổ cắm cao 300", dxfattribs={"layer": "GHI_CHU", "insert": (2000, 1500)})
    dim = msp.add_linear_dim(base=(0, -500), p1=(0, 0), p2=(3000, 0), dxfattribs={"layer": "KICH_THUOC"})
    dim.render()
    return doc


def main():
    fixtures = Path(__file__).parent / "fixtures"
    build().saveas(fixtures / "cad_sample.dxf")
    build(0).saveas(fixtures / "cad_unitless.dxf")  # cùng hình, không ghi đơn vị
    print(fixtures)


if __name__ == "__main__":
    main()
