# syntax=docker/dockerfile:1
# The {{projectName}} API image, built with {{packageManager}}.
#
# The build context is the repository root: the workspace's lockfile and install
# policy live there, so the image installs the same dependency tree as your machine.
#
#   docker build -f backend/Dockerfile -t {{projectName}}-api .                        the API (default target)
#   docker build -f backend/Dockerfile --target migrate -t {{projectName}}-migrate .   applies prisma/migrations, then exits
#
# Installs come only from the committed lockfile. The runtime image is distroless:
# Node.js, the compiled API and its production dependencies, no shell and no package
# manager, running as a non-root numeric user.

FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# The package manager is {{packageManagerSpec}}, the release package.json pins:
# npm and Bun are installed at it; Corepack runs pnpm and Yarn at it.
RUN {{packageManagerSetup}}
WORKDIR /app

FROM base AS build
# The root manifest, the lockfile and pnpm-workspace.yaml (workspace list, build-script
# approvals and overrides). Registry credentials (.npmrc) are left out so they never
# land in an image layer.
COPY package.json {{lockfile}}* pnpm-workspace.yaml* ./
{{workspaceManifestsBackend}}
# The install runs prisma generate (postinstall), which reads the schema and its config.
COPY backend/prisma ./backend/prisma
COPY backend/prisma.config.ts ./backend/
RUN test -f {{lockfile}} || { echo "{{lockfile}} is missing: run \"{{packageManager}} install\" at the repository root and commit it. The image installs exactly what the lockfile pins." >&2; exit 1; }
# The download cache is a BuildKit cache mount: it speeds up rebuilds and stays out of the image.
RUN {{installCache}} {{installBackend}}
COPY backend ./backend
WORKDIR /app/backend
RUN {{packageManager}} run build

# One-off migration job: run it before starting a new release.
FROM build AS migrate
# Package binaries such as prisma, wherever the package manager linked them.
ENV PATH=/app/backend/node_modules/.bin:/app/node_modules/.bin:$PATH
USER 1000:1000
CMD ["prisma", "migrate", "deploy"]

FROM base AS production-dependencies
COPY package.json {{lockfile}}* pnpm-workspace.yaml* ./
{{workspaceManifestsBackend}}
# Production dependencies need no install scripts; skipping them keeps the Prisma CLI out.
RUN {{installCache}} {{installBackendProduction}} --ignore-scripts

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe AS runtime
ENV NODE_ENV=production
# The workspace's node_modules (hoisted or linked, depending on the package manager)
# and the backend's compiled output.
COPY --from=production-dependencies /app /app
COPY --from=build /app/backend/dist /app/backend/dist
WORKDIR /app/backend
USER 65532:65532
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD ["/nodejs/bin/node", "dist/server.js", "healthcheck"]
CMD ["dist/server.js"]
