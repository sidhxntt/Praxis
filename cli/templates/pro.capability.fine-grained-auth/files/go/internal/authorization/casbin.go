package authorization

import (
	"net/http"
	"sync"

	"example.com/{{projectName}}/internal/auth"
	"github.com/casbin/casbin/v2"
	"github.com/casbin/casbin/v2/model"
	"github.com/gin-gonic/gin"
)

var (
	enforcerOnce sync.Once
	enforcer     *casbin.Enforcer
	enforcerErr  error
)

// policyEnforcer builds the model and the example policy once. Replace AddPolicy with a
// persistent adapter (for example the PostgreSQL adapter) before managing real roles.
func policyEnforcer() (*casbin.Enforcer, error) {
	enforcerOnce.Do(func() {
		modelDefinition := model.NewModel()
		modelDefinition.AddDef("r", "r", "sub, obj, act")
		modelDefinition.AddDef("p", "p", "sub, obj, act")
		modelDefinition.AddDef("e", "e", "some(where (p_eft == allow))")
		modelDefinition.AddDef("m", "m", "r.sub == p.sub && r.obj == p.obj && r.act == p.act")
		enforcer, enforcerErr = casbin.NewEnforcer(modelDefinition)
		if enforcerErr == nil {
			_, enforcerErr = enforcer.AddPolicy("admin", "admin", "read")
		}
	})
	return enforcer, enforcerErr
}

// Require denies the request unless the authenticated subject may perform action on resource.
// It fails closed: a missing subject or a policy error is a 403.
func Require(resource string, action string) gin.HandlerFunc {
	return func(c *gin.Context) {
		subject := c.GetString(auth.SubjectKey)
		policies, err := policyEnforcer()
		if subject == "" || err != nil {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "forbidden"})
			return
		}
		allowed, err := policies.Enforce(subject, resource, action)
		if err != nil || !allowed {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "forbidden"})
			return
		}
		c.Next()
	}
}
