# syntax=docker/dockerfile:1.6
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONPATH=/app \
    HF_HOME=/app/.cache/huggingface \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Layer 1 - PyTorch CPU build (~800 MB installed instead of several GB of CUDA libs).
# Kept separate from requirements.txt and pinned, so adding a small package to
# requirements.txt does NOT re-download torch. Bump both versions together.
# The cache mount keeps downloaded wheels between builds (needs BuildKit, the default
# in Docker Desktop / Docker Engine >= 23).
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install torch==2.14.0 torchvision==0.29.0 \
        --index-url https://download.pytorch.org/whl/cpu

# Layer 2 - the rest of the dependencies. Only this layer re-runs when requirements.txt
# changes; torch is already satisfied by layer 1.
COPY requirements.txt ./requirements.txt
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

# Layer 3 - source code. In docker-compose these directories are bind-mounted, so editing
# code never requires a rebuild.
COPY backend ./backend
COPY ai ./ai
COPY database ./database
COPY configs ./configs
COPY scripts ./scripts
COPY ingestion ./ingestion

EXPOSE 8000

CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
