package httpx

import (
	"context"
	"fmt"
	"sync"

	"github.com/casbin/casbin/v2"
	"github.com/casbin/casbin/v2/model"
	"github.com/gin-gonic/gin"
)

// Roles is the allow-list policy (fine-grained-auth): which role may do which action
// on which object. "*" matches anything. Every signed-in user may read their own
// roles; the roles module checks that, because it depends on the request.
var Roles = [][]string{
	{"admin", "*", "*"},
}

// RolesOf reads a user's roles; the roles module implements it, so this layer never
// imports a module. Roles are read on every request rather than kept in the token, so
// a grant or a revocation applies on the user's next request.
type RolesOf func(ctx context.Context, userID string) ([]string, error)

var (
	policyOnce sync.Once
	policy     *casbin.Enforcer
	policyErr  error
)

// enforcer builds the Casbin model and the policy once.
func enforcer() (*casbin.Enforcer, error) {
	policyOnce.Do(func() {
		definition := model.NewModel()
		definition.AddDef("r", "r", "sub, obj, act")
		definition.AddDef("p", "p", "sub, obj, act")
		definition.AddDef("e", "e", "some(where (p.eft == allow))")
		definition.AddDef("m", "m", `r.sub == p.sub && (p.obj == "*" || r.obj == p.obj) && (p.act == "*" || r.act == p.act)`)
		policy, policyErr = casbin.NewEnforcer(definition)
		for _, rule := range Roles {
			if policyErr == nil {
				_, policyErr = policy.AddPolicy(rule[0], rule[1], rule[2])
			}
		}
	})
	return policy, policyErr
}

// Allowed reports whether any of roles may perform action on object.
func Allowed(roles []string, object, action string) (bool, error) {
	policies, err := enforcer()
	if err != nil {
		return false, err
	}
	for _, role := range roles {
		allowed, err := policies.Enforce(role, object, action)
		if err != nil {
			return false, err
		}
		if allowed {
			return true, nil
		}
	}
	return false, nil
}

// Authorize admits the request only when the principal's roles allow action on
// object; it runs after RequireAuth. A refusal is 403 forbidden; a failure to read
// the roles is a 500, never a pass.
func Authorize(rolesOf RolesOf, object, action string) gin.HandlerFunc {
	return func(c *gin.Context) {
		principal, ok := PrincipalOf(c)
		if !ok {
			Fail(c, Unauthorized("A bearer token is required."))
			return
		}
		roles, err := rolesOf(c.Request.Context(), principal.ID)
		if err != nil {
			Fail(c, fmt.Errorf("read the roles of %s: %w", principal.ID, err))
			return
		}
		allowed, err := Allowed(roles, object, action)
		if err != nil {
			Fail(c, err)
			return
		}
		if !allowed {
			Fail(c, Forbidden("You do not have permission to do this."))
			return
		}
		c.Next()
	}
}
