# The same commands CI and `npx praxiflow verify` run. Tool versions are pinned here
# and in .github/workflows/ci.yml; `go run tool@version` downloads each on first use.
GOLANGCI_LINT := github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0
GO_ARCH_LINT := github.com/fe3dback/go-arch-lint@v1.19.3
GOVULNCHECK := golang.org/x/vuln/cmd/govulncheck@v1.11.0
GOSEC := github.com/securego/gosec/v2/cmd/gosec@v2.31.0

.PHONY: deps dev migrate test test-integration lint vet architecture check module

# Resolve every module this project imports and write go.sum. Commit go.sum: CI refuses to run without it.
deps:
	go mod tidy
dev:
	go run ./cmd/api
# Apply db/migrations to DATABASE_URL (the API never migrates at start).
migrate:
	go run ./cmd/migrate
test:
	go test -race ./...
# Needs PostgreSQL at DATABASE_URL (docker compose up -d --wait postgres).
test-integration:
	go test -race -tags integration ./...
lint:
	go run $(GOLANGCI_LINT) run
vet:
	go vet ./...
	go vet -tags integration ./...
# The layer rules from praxis.architecture.json (.go-arch-lint.yml).
architecture:
	go run $(GO_ARCH_LINT) check
check: vet lint architecture test
	test -z "$$(gofmt -l .)"
	go run $(GOVULNCHECK) ./...
	go run $(GOSEC) ./...
# Rename the Go module, for example: make module MODULE=github.com/your-org/{{projectName}}
module:
	@test -n "$(MODULE)" || { echo "usage: make module MODULE=github.com/your-org/{{projectName}}" >&2; exit 1; }
	@current="$$(go list -m)"; \
	go mod edit -module "$(MODULE)" && \
	find . -name '*.go' -not -path './vendor/*' -exec perl -pi -e "s#\"\Q$$current\E/#\"$(MODULE)/#g" {} + && \
	echo "Renamed module $$current to $(MODULE)"
	go build ./...
