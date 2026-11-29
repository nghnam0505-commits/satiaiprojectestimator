"""Document Processor – dịch vụ Python xử lý tài liệu cho SATI AI Project Estimator."""

from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from .excel_inspector import inspect_workbook
from .excel_rows import read_rows

MAX_BYTES = 100 * 1024 * 1024

app = FastAPI(title="SATI Document Processor", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "capabilities": {
            "excel_inspect": True,
            "excel_rows": True,
            "pdf": False,  # Sprint 6–7
            "dxf": False,  # Sprint 7
            "dwg": False,  # Sprint 7 – cần ODA File Converter
            "ocr": False,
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
