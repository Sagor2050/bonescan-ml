"""POST /ocr: reading the text in pictures of a report (S8.1)."""

import io
import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app import main, ocr
from app.contract import OcrResponse
from app.ocr import OcrWord, is_readable, page_text, parse_tsv
from tests.pdf_builder import build_pdf

FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures"
ORIGIN = {"Origin": "http://localhost:5173"}
SIGNED_IN = {**ORIGIN, "Authorization": "Bearer good-token"}
HEADER = (
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\t"
    "left\ttop\twidth\theight\tconf\ttext\n"
)


def tsv(*words: tuple[int, int, int, float, str]) -> str:
    """A Tesseract word table with a page row and one row per word."""
    rows = [HEADER, "1\t1\t0\t0\t0\t0\t0\t0\t100\t100\t-1\t\n"]
    for number, (block, paragraph, line, confidence, text) in enumerate(words, 1):
        rows.append(
            f"5\t1\t{block}\t{paragraph}\t{line}\t{number}\t0\t0\t10\t10\t{confidence}\t{text}\n"
        )
    return "".join(rows)


def picture(width: int = 400, height: int = 300, kind: str = "PNG") -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), "white").save(buffer, format=kind)
    return buffer.getvalue()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "token_is_valid", lambda token: token == "good-token")
    return TestClient(main.app)


@pytest.fixture
def fake_tesseract(monkeypatch):
    """Read each picture as words that name its width, so order can be checked.

    A picture 999 pixels wide (1998 once doubled) reads as nothing.
    """

    def recognize(image):
        if image.width == 1998:
            return tsv()
        return tsv((1, 1, 1, 95.0, "page"), (1, 1, 1, 95.0, "width"), (1, 1, 1, 95.0, str(image.width)))

    monkeypatch.setattr(ocr, "recognize", recognize)


def post(client, *files: tuple[str, bytes, str]):
    return client.post(
        "/ocr",
        headers=SIGNED_IN,
        files=[("file", file) for file in files],
    )


# The word table


def test_words_are_put_back_into_lines_and_paragraphs():
    words = parse_tsv(
        tsv(
            (1, 1, 1, 96, "EXAM:"),
            (1, 1, 1, 96, "XR"),
            (1, 1, 2, 96, "WRIST"),
            (1, 2, 1, 96, "FINDINGS:"),
            (2, 1, 1, 96, "IMPRESSION:"),
        )
    )
    assert page_text(words) == "EXAM: XR\nWRIST\n\nFINDINGS:\n\nIMPRESSION:"


def test_rows_that_are_not_words_are_skipped():
    table = HEADER + "4\t1\t1\t1\t1\t0\t0\t0\t9\t9\t-1\t\n5\t1\t1\t1\t1\t1\t0\t0\t9\t9\t-1\t \n"
    assert parse_tsv(table) == []


@pytest.mark.parametrize(
    "confidences, readable",
    [
        ([90, 90, 90], True),
        ([90, 90], False),
        ([], False),
        ([30, 40, 50, 60], False),
        ([60, 60, 60], True),
    ],
    ids=["clear", "too-few-words", "blank", "blurry", "just-clear-enough"],
)
def test_a_page_is_readable_with_enough_clear_words(confidences, readable):
    words = [OcrWord(1, 1, 1, c, "word") for c in confidences]
    assert is_readable(words) is readable


# The endpoint


def test_pictures_are_read_in_the_order_given(client, fake_tesseract):
    response = post(
        client,
        ("2.png", picture(width=300), "image/png"),
        ("1.jpg", picture(width=200, kind="JPEG"), "image/jpeg"),
    )
    assert response.status_code == 200
    pages = OcrResponse.model_validate(response.json()).pages
    assert [(p.page, p.text) for p in pages] == [
        (1, "page width 600"),
        (2, "page width 400"),
    ]


def test_each_page_of_a_scanned_pdf_is_read(client, fake_tesseract):
    data = build_pdf([[], [], []])
    response = post(client, ("scan.pdf", data, "application/pdf"))
    assert response.status_code == 200
    assert [p["page"] for p in response.json()["pages"]] == [1, 2, 3]


def test_an_unreadable_page_is_named_and_nothing_is_returned(client, fake_tesseract):
    response = post(
        client,
        ("1.png", picture(), "image/png"),
        ("2.png", picture(width=999), "image/png"),
        ("3.png", picture(), "image/png"),
    )
    assert response.status_code == 422
    body = response.json()
    assert body["refusal"] == "unreadable_page"
    assert body["pages"] == [2]
    assert "page 2" in body["message"]


def test_when_no_page_can_be_read_every_page_is_named(client, fake_tesseract):
    response = post(
        client,
        ("1.png", picture(width=999), "image/png"),
        ("2.png", picture(width=999), "image/png"),
    )
    assert response.json()["pages"] == [1, 2]
    assert "pages 1, 2" in response.json()["message"]


@pytest.mark.parametrize(
    "files, code",
    [
        ([("a.docx", b"PK\x03\x04 a Word file", "application/octet-stream")], "not_image"),
        ([("a.png", b"\x89PNG\r\n\x1a\n damaged", "image/png")], "not_image"),
        (
            [("a.png", picture(), "image/png"), ("b.pdf", build_pdf([[]]), "application/pdf")],
            "not_image",
        ),
        ([(f"{n}.png", picture(), "image/png") for n in range(11)], "too_many_images"),
        ([("a.png", picture() + b"0" * (10 * 1024 * 1024), "image/png")], "too_large"),
        ([("a.pdf", build_pdf([[]] * 11), "application/pdf")], "too_many_pages"),
        ([("a.pdf", b"%PDF-1.4 damaged", "application/pdf")], "not_pdf"),
    ],
    ids=[
        "word-file",
        "damaged-png",
        "pdf-among-pictures",
        "11-pictures",
        "over-10-mb",
        "11-page-scan",
        "damaged-pdf",
    ],
)
def test_files_that_fail_a_check_are_refused(client, fake_tesseract, files, code):
    response = post(client, *files)
    assert response.status_code == 422
    assert response.json() == {"refusal": code, "message": main.refusal_message(main.ReportRefused(code))}


def test_10_pictures_are_accepted(client, fake_tesseract):
    files = [(f"{n}.png", picture(), "image/png") for n in range(10)]
    assert post(client, *files).status_code == 200


def test_a_request_without_files_is_rejected(client):
    response = client.post("/ocr", headers=SIGNED_IN, data={"text": "hello"})
    assert response.status_code == 422


def test_a_signed_out_request_is_refused(client):
    response = client.post(
        "/ocr", headers=ORIGIN, files={"file": ("a.png", picture(), "image/png")}
    )
    assert response.status_code == 401


def test_missing_tesseract_is_a_service_error(client, monkeypatch):
    def missing(image):
        raise ocr.OcrUnavailable()

    monkeypatch.setattr(ocr, "recognize", missing)
    response = post(client, ("a.png", picture(), "image/png"))
    assert response.status_code == 503


# With Tesseract itself


needs_tesseract = pytest.mark.skipif(
    shutil.which("tesseract") is None, reason="tesseract isn't installed"
)


def screenshot_of(text: str) -> bytes:
    """Draw report text as a screenshot would show it."""
    font = ImageFont.load_default(size=28)
    lines = text.split("\n")
    image = Image.new("RGB", (1800, 60 + 44 * len(lines)), "white")
    draw = ImageDraw.Draw(image)
    for number, line in enumerate(lines):
        draw.text((30, 30 + 44 * number), line, fill="black", font=font)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


@needs_tesseract
def test_a_screenshot_of_report_b1_gives_its_findings(client):
    report = (FIXTURES / "report-b1.txt").read_text().rstrip("\n")
    response = post(client, ("b1.png", screenshot_of(report), "image/png"))
    assert response.status_code == 200
    text = "\n".join(page["text"] for page in response.json()["pages"])

    read = client.post("/read", headers=SIGNED_IN, data={"text": text}).json()
    expected = json.loads((FIXTURES / "read-b1-pasted.json").read_text())
    found = [(f["bone"], f["side"], f["status"], f["certainty"]) for f in read["findings"]]
    wanted = [(f["bone"], f["side"], f["status"], f["certainty"]) for f in expected["findings"]]
    assert found == wanted
    assert read["exam_date"] == expected["exam_date"]


@needs_tesseract
def test_a_blank_picture_is_unreadable(client):
    response = post(client, ("blank.png", picture(), "image/png"))
    assert response.json()["refusal"] == "unreadable_page"
