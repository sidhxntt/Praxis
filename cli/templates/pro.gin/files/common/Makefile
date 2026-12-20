.PHONY: deps generate test check module
# Resolve every module this project imports and write go.sum. Commit go.sum: CI refuses to run without it.
deps:
	go mod tidy
generate:
	sqlc generate
	oapi-codegen -generate types,gin -package api openapi/openapi.yaml > internal/api/openapi.gen.go
test:
	go test -race ./...
check:
	gofmt -w .
	go vet ./...
	golangci-lint run
	govulncheck ./...
	gosec ./...
# Rename the Go module, for example: make module MODULE=github.com/your-org/{{projectName}}
module:
	@test -n "$(MODULE)" || { echo "usage: make module MODULE=github.com/your-org/{{projectName}}" >&2; exit 1; }
	@current="$$(go list -m)"; \
	go mod edit -module "$(MODULE)" && \
	find . -name '*.go' -not -path './vendor/*' -exec perl -pi -e "s#\"\Q$$current\E/#\"$(MODULE)/#g" {} + && \
	echo "Renamed module $$current to $(MODULE)"
	go build ./...
