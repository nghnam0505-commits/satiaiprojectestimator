"""Document Processor – dịch vụ Python xử lý tài liệu cho SATI AI Project Estimator."""

from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, Response, UploadFile

from .cad_reader import analyze_dwg, analyze_dxf, dwg_available
from .excel_inspector import inspect_workbook
from .excel_rows import read_rows
from .ocr import ocr_available, ocr_image, ocr_pdf
from .pdf_reader import pdf_text, render_page

MAX_BYTES = 100 * 1024 * 1024

app = FastAPI(title="SATI Document Processor", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "capabilities": {
            "excel_inspect": True,
            "excel_rows": True,
            "pdf_text": True,
            "pdf_render": True,
            "pdf_ocr": ocr_available(),  # Tesseract (vie+eng) – chạy cục bộ
            "image_ocr": ocr_available(),
            "dxf": True,  # ezdxf – đọc layer, block, đường, diện tích, chữ, kích thước
            "dwg": dwg_available(),  # cần LibreDWG dwg2dxf hoặc ODA File Converter trên máy chủ
            "ocr": ocr_available(),
        },
    }


async def _read_xlsx(file: UploadFile) -> tuple[str, bytes]:
    name = file.filename or ""
    if not name.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file .xlsx/.xlsm")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File vượt quá 100 MB")
    return name, content


@app.post("/excel/inspect")
async def excel_inspect(file: Annotated[UploadFile, File()]) -> dict:
    name, content = await _read_xlsx(file)
    try:
        return inspect_workbook(content, name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/excel/rows")
async def excel_rows(
    file: Annotated[UploadFile, File()],
    sheet: Annotated[str, Form()],
    start_row: Annotated[int, Form()],
    end_row: Annotated[int | None, Form()] = None,
    columns: Annotated[str | None, Form()] = None,
) -> dict:
    """Trả dữ liệu thô (giá trị + công thức + lỗi) của vùng dòng – phục vụ import có mapping."""
    _, content = await _read_xlsx(file)
    cols = [c.strip().upper() for c in columns.split(",") if c.strip()] if columns else None
    try:
        return read_rows(content, sheet, start_row, end_row, cols)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


async def _read_pdf(file: UploadFile) -> bytes:
    name = file.filename or ""
    if not name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file .pdf")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File vượt quá 100 MB")
    return content


@app.post("/pdf/text")
async def pdf_text_endpoint(
    file: Annotated[UploadFile, File()],
    pages: Annotated[str | None, Form()] = None,
) -> dict:
    """Văn bản từng trang (lớp chữ của PDF). `pages` dạng "1,3,5"."""
    content = await _read_pdf(file)
    try:
        wanted = [int(p) for p in pages.split(",") if p.strip()] if pages else None
        return pdf_text(content, wanted)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/pdf/render")
async def pdf_render_endpoint(
    file: Annotated[UploadFile, File()],
    page: Annotated[int, Form()],
    dpi: Annotated[int, Form()] = 110,
) -> Response:
    content = await _read_pdf(file)
    try:
        png = render_page(content, page, dpi)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return Response(content=png, media_type="image/png")


def _ocr_error(exc: Exception) -> HTTPException:
    if isinstance(exc, RuntimeError):
        return HTTPException(status_code=503, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@app.post("/pdf/ocr")
async def pdf_ocr_endpoint(
    file: Annotated[UploadFile, File()],
    pages: Annotated[str | None, Form()] = None,
) -> dict:
    """OCR trang PDF scan (Tesseract vie+eng). Kết quả kèm độ tin cậy – người dùng phải kiểm tra."""
    content = await _read_pdf(file)
    try:
        wanted = [int(p) for p in pages.split(",") if p.strip()] if pages else None
        return ocr_pdf(content, wanted)
    except (ValueError, RuntimeError) as exc:
        raise _ocr_error(exc) from exc


@app.post("/image/ocr")
async def image_ocr_endpoint(file: Annotated[UploadFile, File()]) -> dict:
    name = (file.filename or "").lower()
    if not name.endswith((".png", ".jpg", ".jpeg")):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ ảnh .png, .jpg, .jpeg")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File vượt quá 100 MB")
    try:
        return ocr_image(content)
    except (ValueError, RuntimeError) as exc:
        raise _ocr_error(exc) from exc


async def _read_cad(file: UploadFile, ext: str) -> tuple[str, bytes]:
    name = file.filename or ""
    if not name.lower().endswith(ext):
        raise HTTPException(status_code=400, detail=f"Chỉ hỗ trợ file {ext}")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File vượt quá 100 MB")
    return name, content


@app.post("/cad/dxf")
async def cad_dxf_endpoint(file: Annotated[UploadFile, File()]) -> dict:
    """Phân tích bản vẽ DXF (Model space). Số liệu tham khảo – người dùng phải kiểm tra trước khi đưa vào BOQ."""
    name, content = await _read_cad(file, ".dxf")
    try:
        return analyze_dxf(content, name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/cad/dwg")
async def cad_dwg_endpoint(file: Annotated[UploadFile, File()]) -> dict:
    """DWG → DXF bằng công cụ trên máy chủ rồi phân tích. 503 nếu máy chủ chưa có công cụ chuyển đổi."""
    name, content = await _read_cad(file, ".dwg")
    try:
        return analyze_dwg(content, name)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
