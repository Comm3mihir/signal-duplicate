"""Bounded document extraction for anonymous research sessions."""

import io
from pathlib import PurePath
from zipfile import ZipFile

from docx import Document
from openpyxl import load_workbook
from pypdf import PdfReader

MAX_TEXT = 32_000


def extract(filename, raw):
    suffix = PurePath(filename).suffix.lower()
    if suffix == ".txt":
        text = raw.decode("utf-8-sig")
    elif suffix == ".pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError("This file is not a PDF.")
        reader = PdfReader(io.BytesIO(raw))
        if reader.is_encrypted or len(reader.pages) > 100:
            raise ValueError("Use an unencrypted PDF with no more than 100 pages.")
        sections = []
        remaining = MAX_TEXT
        for index, page in enumerate(reader.pages, 1):
            value = (page.extract_text() or "").strip()[:remaining]
            if value:
                section = f"Page {index}\n{value}"
                sections.append(section)
                remaining -= len(section)
                if remaining <= 0:
                    break
        text = "\n\n".join(sections)
        if not text:
            raise ValueError("This PDF contains no extractable text. Run OCR on scanned pages first.")
    elif suffix in {".docx", ".xlsx"}:
        with ZipFile(io.BytesIO(raw)) as container:
            members = container.infolist()
            expected = "word/document.xml" if suffix == ".docx" else "xl/workbook.xml"
            if expected not in container.namelist() or len(members) > 1000 or sum(row.file_size for row in members) > 24_000_000:
                raise ValueError("This Office file is invalid or exceeds the expanded size limit.")
        if suffix == ".docx":
            doc = Document(io.BytesIO(raw))
            text = "\n".join(paragraph.text for paragraph in doc.paragraphs)
            tables = ["\n".join(" | ".join(cell.text for cell in row.cells) for row in table.rows) for table in doc.tables]
            text += "\n" + "\n\n".join(tables)
        else:
            book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
            try:
                sheets = []
                for sheet in book.worksheets[:20]:
                    rows = [" | ".join(str(cell)[:300] if cell is not None else "" for cell in row)
                            for row in sheet.iter_rows(max_row=min(sheet.max_row or 500, 500),
                                                       max_col=min(sheet.max_column or 40, 40), values_only=True)
                            if any(cell is not None for cell in row)]
                    if rows:
                        sheets.append(f"Sheet: {sheet.title}\n" + "\n".join(rows))
                text = "\n\n".join(sheets)
            finally:
                book.close()
    else:
        raise ValueError("Use a PDF, DOCX, XLSX or UTF-8 text file.")
    if not text.strip():
        raise ValueError("No readable text was found.")
    return text.strip()[:MAX_TEXT]
