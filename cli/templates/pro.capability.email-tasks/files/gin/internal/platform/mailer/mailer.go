// Package mailer is the SMTP adapter (email-tasks). Only cmd/worker sends: the API
// queues email with the notifications module and never talks to SMTP itself.
package mailer

import (
	"context"
	"fmt"
	"net"
	"strconv"

	mail "github.com/wneessen/go-mail"

	"example.com/{{projectName}}/internal/config"
)

// Mailer sends plain-text email through the configured relay.
type Mailer struct {
	cfg config.Email
}

// New returns the mailer; it does no I/O.
func New(cfg config.Email) *Mailer { return &Mailer{cfg: cfg} }

// Name implements lifecycle.Component.
func (m *Mailer) Name() string { return "mailer" }

// Start checks that the relay accepts connections.
func (m *Mailer) Start(ctx context.Context) error {
	dialer := net.Dialer{Timeout: m.cfg.ConnectTimeout}
	conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(m.cfg.Host, strconv.Itoa(m.cfg.Port)))
	if err != nil {
		return fmt.Errorf("reach the SMTP relay %s:%d: %w", m.cfg.Host, m.cfg.Port, err)
	}
	return conn.Close()
}

// Stop has nothing to release: every message opens its own connection.
func (m *Mailer) Stop(context.Context) error { return nil }

// Send delivers one message.
func (m *Mailer) Send(ctx context.Context, to, subject, body string) error {
	message := mail.NewMsg()
	if err := message.From(m.cfg.From); err != nil {
		return fmt.Errorf("set the sender: %w", err)
	}
	if err := message.To(to); err != nil {
		return fmt.Errorf("set the recipient: %w", err)
	}
	message.Subject(subject)
	message.SetBodyString(mail.TypeTextPlain, body)
	policy := mail.TLSOpportunistic
	if m.cfg.RequireTLS {
		policy = mail.TLSMandatory
	}
	options := []mail.Option{mail.WithPort(m.cfg.Port), mail.WithTLSPolicy(policy), mail.WithTimeout(m.cfg.ConnectTimeout)}
	if m.cfg.Username != "" {
		// Auto-discovery picks the strongest mechanism the server offers and never sends PLAIN over an unencrypted link.
		options = append(options, mail.WithSMTPAuth(mail.SMTPAuthAutoDiscover), mail.WithUsername(m.cfg.Username), mail.WithPassword(m.cfg.Password))
	}
	client, err := mail.NewClient(m.cfg.Host, options...)
	if err != nil {
		return fmt.Errorf("create the SMTP client: %w", err)
	}
	if err := client.DialAndSendWithContext(ctx, message); err != nil {
		return fmt.Errorf("send email: %w", err)
	}
	return nil
}
