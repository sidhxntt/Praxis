package config

import "time"

// developmentSigningKey is used only when JWT_SIGNING_KEY is unset outside production;
// production refuses to start without a real key of 32 characters or more.
const developmentSigningKey = "local-development-only-jwt-signing-key-0123456789" // #nosec G101 -- local-only fallback

// Auth is the API's own JWTs (jwt-auth): HS256 access tokens and single-use refresh tokens.
type Auth struct {
	SigningKey string
	Issuer     string
	AccessTTL  time.Duration
	RefreshTTL time.Duration
}

func (r *reader) auth(production bool) Auth {
	key := r.String("JWT_SIGNING_KEY", "")
	switch {
	case key == "" && production:
		r.fail("JWT_SIGNING_KEY", "is required in production")
	case key == "":
		key = developmentSigningKey
	case len(key) < MinSecretLength:
		r.fail("JWT_SIGNING_KEY", "must be at least 32 characters")
	}
	return Auth{
		SigningKey: key,
		Issuer:     "{{projectName}}-api",
		AccessTTL:  time.Duration(r.integer("JWT_TTL_SECONDS", 900, 60, 30*24*3_600)) * time.Second,
		RefreshTTL: time.Duration(r.integer("JWT_REFRESH_TTL_SECONDS", 604_800, 60, 90*24*3_600)) * time.Second,
	}
}
