"""Extract editable reference text without retaining the original training files."""
import codecs
import math
import zipfile
import zlib
from collections.abc import Callable
from contextlib import closing
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from xml.etree.ElementTree import ParseError

import pypdfium2 as pdfium
from defusedxml.common import DefusedXmlException
from defusedxml.ElementTree import iterparse
from legacy_doc import LegacyDocError, extract_text

from .ocr import MAX_IMAGE_BYTES, OCRProvider, OcrError, recognize_bytes, validate_image


MAX_IMPORT_CHARS = 250_000
MAX_PDF_PAGES = 30
PDF_LOCK = Lock()  # PDFium is not thread-safe, including across separate documents.
WORD_NAMESPACES = {"http://schemas.openxmlformats.org/wordprocessingml/2006/main",
                   "http://purl.oclc.org/ooxml/wordprocessingml/main"}


class ArticleImportError(ValueError):
    pass


def _decode_text(data: bytes) -> str:
    if data.startswith((codecs.BOM_UTF32_LE, codecs.BOM_UTF32_BE)):
        encodings = ("utf-32",)
    elif data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        encodings = ("utf-16",)
    else:
        encodings = ("utf-8-sig", "gb18030")
    for encoding in encodings:
        try:
            text = data.decode(encoding)
        except UnicodeDecodeError:
            continue
        if not any(ord(char) < 32 and char not in "\r\n\t\f" for char in text):
            return text
    raise ArticleImportError("无法读取文本编码，请另存为 UTF-8、带 BOM 的 Unicode 或 GB18030 文本。")


def _docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            document = archive.getinfo("word/document.xml")
            if document.file_size > 12 * 1024 * 1024:
                raise ArticleImportError("Word 正文过大，请分章导入。")
            parts = []
            with archive.open(document) as xml:
                for _, node in iterparse(xml, events=("end",), forbid_dtd=True):
                    namespace, _, tag = node.tag.rpartition("}")
                    if namespace.lstrip("{") in WORD_NAMESPACES:
                        if tag == "t":
                            parts.append(node.text or "")
                        elif tag in {"p", "br", "cr"}:
                            parts.append("\n")
                        elif tag == "tab":
                            parts.append("\t")
                    node.clear()
            return "".join(parts)
    except (zipfile.BadZipFile, KeyError, ParseError, DefusedXmlException, RuntimeError, OSError, EOFError, zlib.error) as exc:
        raise ArticleImportError("无法解析 DOCX，请检查文件是否完整或已加密。") from exc


def _pdf_page(page: pdfium.PdfPage, scan: Path) -> str | Path:
    with closing(page.get_textpage()) as text_page:
        if text_page.count_chars() > MAX_IMPORT_CHARS:
            raise ArticleImportError("PDF 单页文字过多，请选取文章段落后导入。")
        text = text_page.get_text_bounded().strip()
    if text:
        return text
    edge = max(page.get_size())
    if not math.isfinite(edge) or edge <= 0:
        raise ArticleImportError("PDF 页面尺寸无效。")
    with closing(page.render(scale=min(2.5, 2400 / edge))) as bitmap:
        with bitmap.to_pil() as image:
            if image.convert("L").getextrema()[0] > 248:
                return ""
            image.convert("RGB").save(scan, format="JPEG", quality=92)
    return scan


def _pdf_text(data: bytes, get_provider: Callable[[], OCRProvider]) -> str:
    with TemporaryDirectory(prefix="chaoshi-pdf-") as directory:
        pages: list[str | Path] = []
        try:
            with PDF_LOCK, pdfium.PdfDocument(data) as document:
                if len(document) > MAX_PDF_PAGES:
                    raise ArticleImportError(f"单次最多导入 {MAX_PDF_PAGES} 页 PDF，请选取需要训练的页。")
                for number in range(len(document)):
                    with closing(document[number]) as page:
                        pages.append(_pdf_page(page, Path(directory) / f"{number + 1}.jpg"))
        except pdfium.PdfiumError as exc:
            raise ArticleImportError("无法打开 PDF，请检查文件是否完整或已加密。") from exc
        provider = None
        paragraphs = []
        length = 0
        for number, item in enumerate(pages, 1):
            if isinstance(item, Path):
                try:
                    if provider is None:
                        provider = get_provider()
                    item = provider.recognize(item).page_text
                except OcrError as exc:
                    raise ArticleImportError(f"PDF 第 {number} 页识别失败：{exc}") from exc
            length += len(item)
            if length > MAX_IMPORT_CHARS:
                raise ArticleImportError("PDF 正文超过 25 万字，请分章导入。")
            if item:
                paragraphs.append(item)
        return "\n\n".join(paragraphs)


def parse_article(filename: str, data: bytes, get_provider: Callable[[], OCRProvider]) -> str:
    if not data:
        raise ArticleImportError("文件为空，请重新选择。")
    if len(data) > MAX_IMAGE_BYTES:
        raise ArticleImportError("单个文件不能超过 15 MB，请分开导入。")
    suffix = Path(filename).suffix.lower()
    if suffix in {".txt", ".md"}:
        text = _decode_text(data)
    elif suffix == ".docx":
        text = _docx_text(data)
    elif suffix == ".doc":
        try:
            text = extract_text(data).text
        except LegacyDocError as exc:
            raise ArticleImportError("无法读取 Word 97–2003 DOC，请检查文件是否加密，或用 Word 另存为 DOCX。") from exc
    elif suffix == ".pdf":
        text = _pdf_text(data, get_provider)
    elif suffix in {".png", ".jpeg", ".jpg", ".jepg"}:
        image = validate_image(data)
        result = recognize_bytes(get_provider(), data, image.suffix)
        text = result.page_text
    else:
        raise ArticleImportError("请选择 DOC、DOCX、TXT、Markdown、PDF、PNG 或 JPEG 文件。")
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise ArticleImportError("没有提取到正文。纯图片 Word 文档可以另存为 PDF，或直接导入图片。")
    if len(text) > MAX_IMPORT_CHARS:
        raise ArticleImportError("正文超过 25 万字，请分章导入。")
    return text
