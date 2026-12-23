module example.com/{{projectName}}

go 1.27.0

require (
	// @praxis:dependencies
	github.com/gin-gonic/gin v1.12.0
	github.com/go-playground/validator/v10 v10.30.6
	github.com/jackc/pgx/v5 v5.13.0
	github.com/stretchr/testify v1.12.1
	go.yaml.in/yaml/v3 v3.0.6
)

// Minimum patched versions of transitive dependencies, so govulncheck and Trivy pass on a
// fresh project. go mod tidy keeps the ones this build uses (marked // indirect) and drops the rest.
require (
	github.com/quic-go/quic-go v0.59.1
	golang.org/x/crypto v0.62.0
	golang.org/x/net v0.65.0
)
