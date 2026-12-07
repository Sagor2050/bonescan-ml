# The report reader (reader/), as Render runs it.
#
# It lives at the repository root because the reader reads
# web/public/shared/bones.json, the one bone catalog, so the build needs both
# folders. Render's native Python runtime can't install Tesseract, which reads
# reports added as pictures (S8.1), so the reader runs from this image instead.
#
# Build and run it locally from the repository root:
#   docker build -t bonescan-reader .
#   docker run --rm -p 8000:10000 --env-file reader/.env bonescan-reader

FROM python:3.11-slim

# Tesseract and its English data. The reader calls the tesseract program
# directly (app/ocr.py), so no report leaves this server.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /srv/reader
COPY reader/requirements.txt .
RUN pip install -r requirements.txt

COPY reader/app ./app
# app/reading.py finds the catalog two folders above itself.
COPY web/public/shared/bones.json /srv/web/public/shared/bones.json

# The reader keeps nothing, so it needs no write access to its own files.
RUN useradd --system --no-create-home reader
USER reader

# Render sets PORT (10000 by default) and expects the service on 0.0.0.0.
EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
