package auth

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

const SubjectKey = "jwt.subject"

// developmentSigningKey matches the Django stack's local fallback. It is used only when
// JWT_SIGNING_KEY is unset and APP_ENV is development or test; production refuses to start.
const developmentSigningKey = "local-development-only-jwt-signing-key-0123456789" // #nosec G101 -- local-only fallback

type RevocationStore interface {
	// Revoke records jti as revoked and reports whether this call revoked it first.
	Revoke(context.Context, string, time.Time) (bool, error)
	IsRevoked(context.Context, string) (bool, error)
}

type Claims struct {
	TokenType string `json:"token_type"`
	jwt.RegisteredClaims
}

type Pair struct {
	Access  string `json:"access"`
	Refresh string `json:"refresh"`
}

var revocations struct {
	sync.RWMutex
	store RevocationStore
}

func ConfigureRevocations(store RevocationStore) {
	revocations.Lock()
	defer revocations.Unlock()
	revocations.store = store
}

func signingKey() string {
	if key := os.Getenv("JWT_SIGNING_KEY"); key != "" {
		return key
	}
	switch os.Getenv("APP_ENV") {
	case "", "development", "test":
		return developmentSigningKey
	}
	return ""
}

// CheckConfiguration fails startup when tokens could not be signed or verified.
func CheckConfiguration() error {
	if len(signingKey()) < 32 {
		return errors.New("JWT_SIGNING_KEY must contain at least 32 characters")
	}
	return nil
}

func IssuePair(subject string) (Pair, error) {
	access, err := issue(subject, "access", 15*time.Minute)
	if err != nil {
		return Pair{}, err
	}
	refresh, err := issue(subject, "refresh", 7*24*time.Hour)
	if err != nil {
		return Pair{}, err
	}
	return Pair{Access: access, Refresh: refresh}, nil
}

func issue(subject string, tokenType string, lifetime time.Duration) (string, error) {
	key := signingKey()
	if len(key) < 32 || subject == "" {
		return "", errors.New("JWT signing key and subject are required")
	}
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}
	now := time.Now().UTC()
	claims := Claims{TokenType: tokenType, RegisteredClaims: jwt.RegisteredClaims{
		ID: hex.EncodeToString(random), Subject: subject,
		IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(lifetime)),
	}}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(key))
}

func parse(raw string, expectedType string) (*Claims, error) {
	key := signingKey()
	if len(key) < 32 {
		return nil, errors.New("JWT signing key is not configured")
	}
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(token *jwt.Token) (any, error) {
		return []byte(key), nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithExpirationRequired(), jwt.WithIssuedAt())
	if err != nil || !token.Valid || claims.Subject == "" || claims.ID == "" || claims.TokenType != expectedType {
		return nil, errors.New("invalid JWT")
	}
	return claims, nil
}

// RotateRefresh exchanges a refresh token for a new pair exactly once. The revocation insert is
// the single point of truth, so two concurrent requests with the same token cannot both win.
func RotateRefresh(ctx context.Context, raw string) (Pair, error) {
	claims, err := parse(raw, "refresh")
	if err != nil {
		return Pair{}, err
	}
	store := revocationStore()
	if store == nil {
		return Pair{}, errors.New("revocation store is not configured")
	}
	first, err := store.Revoke(ctx, claims.ID, claims.ExpiresAt.Time)
	if err != nil {
		return Pair{}, err
	}
	if !first {
		return Pair{}, errors.New("refresh token is revoked")
	}
	return IssuePair(claims.Subject)
}

// RevokeRefresh revokes a refresh token (logout). Revoking an already revoked token succeeds.
func RevokeRefresh(ctx context.Context, raw string) error {
	claims, err := parse(raw, "refresh")
	if err != nil {
		return err
	}
	store := revocationStore()
	if store == nil {
		return errors.New("revocation store is not configured")
	}
	_, err = store.Revoke(ctx, claims.ID, claims.ExpiresAt.Time)
	return err
}

func revocationStore() RevocationStore {
	revocations.RLock()
	defer revocations.RUnlock()
	return revocations.store
}

func RequireBearer() gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "missing bearer token"})
			return
		}
		claims, err := parse(strings.TrimPrefix(header, "Bearer "), "access")
		store := revocationStore()
		if err == nil && store != nil {
			var revoked bool
			revoked, err = store.IsRevoked(c.Request.Context(), claims.ID)
			if revoked {
				err = errors.New("access token is revoked")
			}
		}
		if err != nil || store == nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid bearer token"})
			return
		}
		c.Set(SubjectKey, claims.Subject)
		c.Next()
	}
}
