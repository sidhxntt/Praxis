module example.com/{{projectName}}

go 1.26

require (
	github.com/gin-gonic/gin v1.12.0
	github.com/go-playground/validator/v10 v10.30.1
	github.com/jackc/pgx/v5 v5.9.2
	github.com/oapi-codegen/oapi-codegen/v2 v2.5.0
	github.com/stretchr/testify v1.11.1
	gopkg.in/yaml.v3 v3.0.1
	// @praxis:dependencies
)

// Minimum patched versions of transitive dependencies, so govulncheck and Trivy pass on a fresh
// project (chi: GHSA-rjr7-jggh-pgcp, through goth in social-auth).
// go mod tidy keeps the ones this build uses (marked // indirect) and drops the rest.
require (
	github.com/go-chi/chi/v5 v5.5.0
	github.com/klauspost/compress v1.20.2
	github.com/quic-go/quic-go v0.59.1
	golang.org/x/net v0.64.0
	golang.org/x/text v0.41.0
	google.golang.org/grpc v1.83.1
)
