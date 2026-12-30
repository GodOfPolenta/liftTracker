# SPDX-License-Identifier: AGPL-3.0-or-later
# Build from the repository root: docker build -f backend/Dockerfile .
FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY backend/pyproject.toml backend/uv.lock backend/README.md ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/src ./src
RUN uv sync --frozen --no-dev

# The exercise animations have their own repository, exercise-animations.
# The commit is named exactly: change it to ship added or replaced animations (backend/animations/README.md).
# The image holds the index and the list of files; each server downloads those it lacks (ADR 0039).
FROM python:3.12-slim AS animations
ARG ANIMATIONS_COMMIT=e8a210e34e7315adca03d971a74d1446439dca4f
ADD https://codeload.github.com/PolentaLabs/exercise-animations/tar.gz/${ANIMATIONS_COMMIT} /tmp/media.tar.gz
RUN mkdir /animations \
    && tar -xzf /tmp/media.tar.gz -C /animations --strip-components=2 --wildcards '*/animations/*' \
    && test -s /animations/index.json
COPY backend/scripts/animations_manifest.py /tmp/
RUN mkdir /shipped && cp /animations/index.json /shipped/ \
    && python /tmp/animations_manifest.py /animations "$ANIMATIONS_COMMIT" > /shipped/manifest.json

# The web app (ADR 0016) is built here and served by the backend as static files.
FROM node:26-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build

FROM python:3.12-slim
LABEL org.opencontainers.image.source="https://github.com/PolentaLabs/liftTracker" \
      org.opencontainers.image.description="liftTracker self-hosted backend" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
RUN useradd --system --uid 10001 --home-dir /app lifttracker && mkdir /data && chown lifttracker /data
COPY --from=build --chown=lifttracker /app /app
COPY --from=animations /shipped /app/animations
COPY --from=web /web/dist /app/web
ENV PATH="/app/.venv/bin:$PATH" LIFTTRACKER_DATA_DIR=/data PYTHONUNBUFFERED=1
USER lifttracker
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"]
CMD ["uvicorn", "lifttracker_backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
