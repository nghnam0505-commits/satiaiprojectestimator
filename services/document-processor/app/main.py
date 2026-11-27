"""Document Processor – dịch vụ Python xử lý tài liệu cho SATI AI Project Estimator."""

from typing import Annotated

from fastapi import FastAPI, File, HTTPException, UploadFile

from .excel_inspector import inspect_workbook

MAX_BYTES = 100 * 1024 * 1024

app = FastAPI(title="SATI Document Processor", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "capabilities": {
            "excel_inspect": True,
            "pdf": False,  # Sprint 6–7
            "dxf": False,  # Sprint 7
            "dwg": False,  # Sprint 7 – cần ODA File Converter
            "ocr": False,
        },
    }


@app.post("/excel/inspect")
async def excel_inspect(file: Annotated[UploadFile, File()]) -> dict:
    name = file.filename or ""
    if not name.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file .xlsx/.xlsm")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File vượt quá 100 MB")
    try:
        return inspect_workbook(content, name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
