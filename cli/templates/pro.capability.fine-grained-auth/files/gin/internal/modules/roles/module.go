// Package roles is fine-grained permissions (fine-grained-auth): the roles of each
// user (user_roles) and the routes that grant, revoke and use them.
//
//	GET    /api/v1/admin                         200 {status: "authorized"}  (admin only)
//	GET    /api/v1/users/{userId}/roles          200 {roles}                 (the user, or an admin)
//	PUT    /api/v1/users/{userId}/roles/{role}   200 {roles}                 (admin only)
//	DELETE /api/v1/users/{userId}/roles/{role}   200 {roles}                 (admin only)
//
// The first admin is granted with SQL (README.md); after that, admins grant roles
// through the API. Other modules guard their routes with
// httpx.Authorize(service.RolesOf, "<object>", "<action>").
package roles

import (
	"github.com/gin-gonic/gin"

	httpx "example.com/{{projectName}}/internal/http"
)

// Register mounts the module's routes under /api/v1 (cmd/api/routes.go).
func Register(api *gin.RouterGroup, service *Service, verifier httpx.Verifier) {
	h := handler{service: service}
	signedIn := httpx.RequireAuth(verifier)
	api.GET("/admin", signedIn, httpx.Authorize(service.RolesOf, "admin", "read"), h.admin)
	api.GET("/users/:userId/roles", signedIn, h.list)
	api.PUT("/users/:userId/roles/:role", signedIn, httpx.Authorize(service.RolesOf, "roles", "manage"), h.grant)
	api.DELETE("/users/:userId/roles/:role", signedIn, httpx.Authorize(service.RolesOf, "roles", "manage"), h.revoke)
}
