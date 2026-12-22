package config

import "time"

// Email is the SMTP relay the worker sends queued email through (email-tasks).
type Email struct {
	Host     string
	Port     int
	Username string
	Password string
	// RequireTLS makes STARTTLS mandatory; otherwise it is used whenever the server offers it.
	RequireTLS     bool
	From           string
	ConnectTimeout time.Duration
}

func (r *reader) email(production bool) Email {
	email := Email{
		Host:           r.String("SMTP_HOST", "localhost"),
		Port:           r.integer("SMTP_PORT", 1025, 1, 65_535),
		Username:       r.String("SMTP_USERNAME", ""),
		Password:       r.String("SMTP_PASSWORD", ""),
		RequireTLS:     r.Boolean("SMTP_USE_TLS", false),
		From:           r.String("EMAIL_FROM", "noreply@example.com"),
		ConnectTimeout: r.milliseconds("SMTP_CONNECT_TIMEOUT_MS", 10_000, 1),
	}
	if (email.Username == "") != (email.Password == "") {
		r.fail("SMTP_USERNAME", "and SMTP_PASSWORD must be set together")
	}
	if production && email.Username != "" && !email.RequireTLS {
		r.fail("SMTP_USE_TLS", "must be true in production when SMTP credentials are set, so they never cross the network in clear text")
	}
	return email
}
