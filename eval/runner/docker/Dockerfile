# One clean container per run: the same image, tools and limits for every arm.
# The base image is pinned by digest and the agent by its exact npm version, so
# a run is reproducible.
FROM node:24.24.0-trixie@sha256:d1ad65ef0c4244223de9fb5fb5752cf756231585484fd1de67e1d66e156ca4c5

ARG CLAUDE_CODE_VERSION
ENV NODE_ENV=development \
    CI=true \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false

# git for the diff the runner collects, ripgrep for the agent's search tool.
RUN apt-get update \
 && apt-get install --yes --no-install-recommends git ripgrep ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN npm install --global "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
 && claude --version

WORKDIR /workspace
