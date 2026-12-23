# The API image. go.sum pins every module and the build uses exactly that:
# -mod=readonly fails instead of changing go.mod or go.sum, and the build stops
# when go.sum is missing. Every command under cmd/ (api, migrate, and the worker,
# scheduler and seed the capabilities add) is built into the same image; Compose
# and Kubernetes pick one with the entrypoint. The runtime image is distroless:
# no shell, no package manager, a numeric non-root user.
FROM golang:1.27.5-alpine3.25@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS build
WORKDIR /src
ENV GOFLAGS=-mod=readonly CGO_ENABLED=0 GOOS=linux
COPY go.mod go.sum* ./
RUN test -f go.sum || { echo "go.sum is missing. Run 'go mod tidy' and commit go.sum." >&2; exit 1; }
RUN go mod download && go mod verify
COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/...

FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=build /out/ /
USER 65532:65532
EXPOSE {{backendPort}}
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 CMD ["/api", "healthcheck"]
ENTRYPOINT ["/api"]
