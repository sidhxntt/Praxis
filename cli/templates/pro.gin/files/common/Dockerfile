FROM golang:1.26-alpine AS builder
RUN apk add --no-cache ca-certificates git
WORKDIR /src
# go.sum pins every module, and the build uses exactly that: -mod=readonly fails instead of
# changing go.mod or go.sum. The build stops when go.sum is missing.
ENV GOFLAGS=-mod=readonly
COPY go.mod go.sum* ./
RUN test -f go.sum || { echo "go.sum is missing. Run 'go mod tidy' and commit go.sum." >&2; exit 1; }
RUN go mod download && go mod verify
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/api /api
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/api"]
