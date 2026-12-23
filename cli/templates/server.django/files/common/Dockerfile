FROM python:3.13.18-slim-trixie AS builder
RUN pip install --no-cache-dir pdm==2.29.8
WORKDIR /app
# pdm.lock pins every package and its hashes, and the image installs exactly that. The build
# stops when pdm.lock is missing or no longer matches pyproject.toml instead of resolving afresh.
COPY pyproject.toml pdm.lock* ./
RUN test -f pdm.lock || { echo "pdm.lock is missing. Run 'pdm lock' (or 'pdm install') and commit pdm.lock." >&2; exit 1; }
RUN pdm install --check --frozen-lockfile --prod --no-editable

FROM python:3.13.18-slim-trixie AS runtime
# The application runs from the locked virtual environment and never installs a package at run
# time, so the base image's own pip (with the urllib3, msgpack and setuptools it vendors) is removed
# rather than shipped and scanned.
RUN python -m pip uninstall --yes pip setuptools wheel
ENV PATH="/app/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000
# gunicorn 26 opens a control socket under $HOME/.gunicorn; /app stays root-owned so the app user
# cannot rewrite its own code, and the container does not need the control interface.
ENV GUNICORN_CMD_ARGS="--no-control-socket"
# A numeric user (not just a name) lets Kubernetes verify runAsNonRoot; the manifests set uid 10001.
RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app --home /app app
WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
COPY --chown=app:app . .
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD ["python", "-m", "config.healthcheck"]
# Migrations are their own one-shot command (docker compose run --rm migrate, the Kubernetes
# init container): `python manage.py migrate --noinput`. The web process never applies them.
CMD ["gunicorn", "-c", "config/gunicorn.py", "config.asgi:application"]
