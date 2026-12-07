"""Read the text in pictures of a report (S8.1).

A report can come as up to 10 PNG or JPEG pictures, or as one PDF of scanned
pages. Each page is read with Tesseract, which runs on this server, so the
report never leaves it. Like the rest of the reader, nothing is kept or logged.

The patient checks and corrects the text before any findings are picked out,
then the web app sends the corrected text to `POST /read` as pasted text.
"""

import csv
import io
import os
import subprocess
import warnings
from dataclasses import dataclass

import pypdfium2 as pdfium
from PIL import Image, ImageOps

from app import logging_setup  # noqa: F401
from app.contract import OcrPage, OcrResponse
from app.pdf import MAX_BYTES, MAX_PAGES, ReportRefused

MAX_IMAGES = 10
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"

# Scanned PDF pages are drawn at 300 dots per inch, the resolution Tesseract
# is tuned for. No side of a page image goes over MAX_SIDE pixels, which keeps
# reading time and memory bounded for very large pages and photos.
SCAN_DPI = 300
MAX_SIDE = 4000
# Screenshots are often small. Doubling them gives Tesseract letters of a size
# it reads well.
SMALL_SIDE = 2000
MAX_PIXELS = 60_000_000
TESSERACT_TIMEOUT_SECONDS = 60

# A page is readable when Tesseract finds at least MIN_WORDS words and is, on
# average, at least MIN_MEAN_CONFIDENCE percent sure of them. These are
# starting values: the OQ2 test with photos of printed reports should set them.
MIN_WORDS = 3
MIN_MEAN_CONFIDENCE = 60.0


class OcrUnavailable(Exception):
    """Tesseract isn't installed or didn't finish, so no picture can be read."""


@dataclass(frozen=True)
class OcrWord:
    block: int
    paragraph: int
    line: int
    confidence: float
    text: str


def read_pictures(files: list[bytes]) -> OcrResponse:
    """Read each page's text, in the order given.

    Raise ReportRefused if a file fails a check or a page can't be read.
    """
    images = _pages_from_files(files)
    pages: list[OcrPage] = []
    unreadable: list[int] = []
    for number, image in enumerate(images, start=1):
        words = parse_tsv(recognize(_prepare(image)))
        if not is_readable(words):
            unreadable.append(number)
        pages.append(OcrPage(page=number, text=page_text(words)))
    if unreadable:
        raise ReportRefused("unreadable_page", pages=unreadable)
    return OcrResponse(pages=pages)


def _pages_from_files(files: list[bytes]) -> list[Image.Image]:
    if not files:
        raise ReportRefused("not_image")
    if len(files) > MAX_IMAGES:
        raise ReportRefused("too_many_images")
    if any(len(data) > MAX_BYTES for data in files):
        raise ReportRefused("too_large")
    if len(files) == 1 and b"%PDF-" in files[0][:1024]:
        return _render_pdf(files[0])
    return [_open_image(data) for data in files]


def _open_image(data: bytes) -> Image.Image:
    if not data.startswith((PNG_SIGNATURE, JPEG_SIGNATURE)):
        raise ReportRefused("not_image")
    try:
        with warnings.catch_warnings():
            # A huge picture is refused instead of filling the server's memory.
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            Image.MAX_IMAGE_PIXELS = MAX_PIXELS
            image = Image.open(io.BytesIO(data))
            image.load()
    except Exception as error:
        # The error isn't logged, because it could quote the file's content.
        raise ReportRefused("not_image") from error
    # Phone photos are often stored sideways, with a note saying which way is up.
    return ImageOps.exif_transpose(image)


def _render_pdf(data: bytes) -> list[Image.Image]:
    try:
        document = pdfium.PdfDocument(data)
    except Exception as error:
        raise ReportRefused("not_pdf") from error
    try:
        if len(document) > MAX_PAGES:
            raise ReportRefused("too_many_pages")
        images = []
        for page in document:
            width, height = page.get_size()
            scale = min(SCAN_DPI / 72, MAX_SIDE / max(width, height, 1))
            images.append(page.render(scale=scale).to_pil())
        return images
    except ReportRefused:
        raise
    except Exception as error:
        raise ReportRefused("not_pdf") from error
    finally:
        document.close()


def _prepare(image: Image.Image) -> Image.Image:
    """Turn a page into a gray picture of a size Tesseract reads well."""
    image = image.convert("L")
    longest = max(image.size)
    if longest < SMALL_SIDE:
        image = image.resize((image.width * 2, image.height * 2), Image.Resampling.LANCZOS)
    elif longest > MAX_SIDE:
        image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    return image


def recognize(image: Image.Image) -> str:
    """Run Tesseract on one page and return its word table (TSV)."""
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    try:
        result = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "3", "tsv"],
            input=buffer.getvalue(),
            capture_output=True,
            timeout=TESSERACT_TIMEOUT_SECONDS,
            check=False,
            # One thread gives the same text every time for the same picture.
            env={**os.environ, "OMP_THREAD_LIMIT": "1"},
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise OcrUnavailable() from error
    if result.returncode != 0:
        # stderr isn't logged, because it could quote the page's text.
        raise OcrUnavailable()
    return result.stdout.decode("utf-8", errors="replace")


def parse_tsv(tsv: str) -> list[OcrWord]:
    """Keep the words from Tesseract's table, in reading order."""
    words = []
    rows = csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE)
    for row in rows:
        text = (row.get("text") or "").strip()
        if row.get("level") != "5" or not text:
            continue
        confidence = float(row["conf"])
        if confidence < 0:
            continue
        words.append(
            OcrWord(
                block=int(row["block_num"]),
                paragraph=int(row["par_num"]),
                line=int(row["line_num"]),
                confidence=confidence,
                text=text,
            )
        )
    return words


def page_text(words: list[OcrWord]) -> str:
    """Put a page's words back into lines, with a blank line between paragraphs."""
    text = ""
    previous = None
    for word in words:
        if previous is None:
            pass
        elif (word.block, word.paragraph) != (previous.block, previous.paragraph):
            text += "\n\n"
        elif word.line != previous.line:
            text += "\n"
        else:
            text += " "
        text += word.text
        previous = word
    return text


def is_readable(words: list[OcrWord]) -> bool:
    if len(words) < MIN_WORDS:
        return False
    mean = sum(word.confidence for word in words) / len(words)
    return mean >= MIN_MEAN_CONFIDENCE
