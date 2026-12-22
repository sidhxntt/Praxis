package auth

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"

	"example.com/{{projectName}}/internal/config"
)

const (
	accessToken  = "access"
	refreshToken = "refresh"
)

// claims are the API's JWT claims: the user ID as subject, a unique ID (jti) for revocation.
type claims struct {
	TokenType string `json:"token_type"`
	Email     string `json:"email,omitempty"`
	jwt.RegisteredClaims
}

// Pair is an access token and the single-use refresh token that replaces it.
type Pair struct {
	Access  string
	Refresh string
}

type tokens struct {
	cfg config.Auth
}

var errInvalidToken = errors.New("invalid token")

func (t tokens) issue(userID, email string) (Pair, error) {
	access, err := t.sign(userID, email, accessToken, t.cfg.AccessTTL)
	if err != nil {
		return Pair{}, err
	}
	refresh, err := t.sign(userID, email, refreshToken, t.cfg.RefreshTTL)
	if err != nil {
		return Pair{}, err
	}
	return Pair{Access: access, Refresh: refresh}, nil
}

func (t tokens) sign(userID, email, tokenType string, lifetime time.Duration) (string, error) {
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}
	now := time.Now().UTC()
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims{TokenType: tokenType, Email: email, RegisteredClaims: jwt.RegisteredClaims{
		ID:        hex.EncodeToString(random),
		Subject:   userID,
		Issuer:    t.cfg.Issuer,
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(lifetime)),
	}})
	return token.SignedString([]byte(t.cfg.SigningKey))
}

// parse verifies the signature (HS256 only), the issuer, the expiry and the token type.
func (t tokens) parse(raw, tokenType string) (*claims, error) {
	parsed := &claims{}
	token, err := jwt.ParseWithClaims(raw, parsed, func(*jwt.Token) (any, error) { return []byte(t.cfg.SigningKey), nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithIssuer(t.cfg.Issuer),
		jwt.WithExpirationRequired(), jwt.WithIssuedAt())
	if err != nil || !token.Valid || parsed.Subject == "" || parsed.ID == "" || parsed.TokenType != tokenType {
		return nil, errInvalidToken
	}
	return parsed, nil
}

func hashPassword(password string, cost int) (string, error) {
	hash, err := bcrypt.GenerateFromPassword([]byte(password), cost)
	return string(hash), err
}
