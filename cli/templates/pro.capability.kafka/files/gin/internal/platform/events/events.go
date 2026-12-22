// Package events is the Kafka adapter (kafka): publish JSON events to KAFKA_TOPIC and
// consume them in the KAFKA_GROUP_ID consumer group, committing each batch after its
// handler succeeds.
package events

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/twmb/franz-go/pkg/kgo"
	"github.com/twmb/franz-go/pkg/sasl/plain"

	"example.com/{{projectName}}/internal/config"
)

// Events owns the client. New does no blocking I/O; Start verifies a broker answers.
type Events struct {
	client *kgo.Client
	cfg    config.Kafka
}

// New builds the client. AllowAutoTopicCreation lets the first publish create
// KAFKA_TOPIC where the broker permits it (the local Redpanda does); create it with
// your provisioning tooling where auto-creation is disabled.
func New(cfg config.Kafka) (*Events, error) {
	options := []kgo.Opt{
		kgo.SeedBrokers(cfg.Brokers...),
		kgo.ClientID(cfg.ClientID),
		kgo.AllowAutoTopicCreation(),
		kgo.ConsumerGroup(cfg.GroupID),
		kgo.ConsumeTopics(cfg.Topic),
		kgo.ConsumeResetOffset(kgo.NewOffset().AtStart()),
		kgo.DisableAutoCommit(),
		kgo.RequestTimeoutOverhead(cfg.Timeout),
	}
	if cfg.Username != "" {
		options = append(options, kgo.SASL(plain.Auth{User: cfg.Username, Pass: cfg.Password}.AsMechanism()))
	}
	if cfg.TLS {
		options = append(options, kgo.DialTLSConfig(&tls.Config{MinVersion: tls.VersionTLS12}))
	}
	client, err := kgo.NewClient(options...)
	if err != nil {
		return nil, fmt.Errorf("create the Kafka client: %w", err)
	}
	return &Events{client: client, cfg: cfg}, nil
}

// Name implements lifecycle.Component.
func (e *Events) Name() string { return "events" }

// Start verifies that a broker answers.
func (e *Events) Start(ctx context.Context) error { return e.Check(ctx) }

// Stop closes the client.
func (e *Events) Stop(context.Context) error {
	e.client.Close()
	return nil
}

// Check is the readiness check.
func (e *Events) Check(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, e.cfg.Timeout)
	defer cancel()
	return e.client.Ping(ctx)
}

// Publish sends one event, keyed for partitioning.
func (e *Events) Publish(ctx context.Context, key string, payload any) error {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return e.client.ProduceSync(ctx, &kgo.Record{Topic: e.cfg.Topic, Key: []byte(key), Value: encoded}).FirstErr()
}

// Consume calls handle for each event until ctx ends or handle fails; each batch is
// committed after every record in it was handled.
func (e *Events) Consume(ctx context.Context, handle func(context.Context, []byte) error) error {
	for {
		fetches := e.client.PollFetches(ctx)
		if err := fetches.Err(); err != nil {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return err
			}
			return fmt.Errorf("poll Kafka: %w", err)
		}
		var handleErr error
		fetches.EachRecord(func(record *kgo.Record) {
			if handleErr == nil {
				handleErr = handle(ctx, record.Value)
			}
		})
		if handleErr != nil {
			return handleErr
		}
		if err := e.client.CommitRecords(ctx, fetches.Records()...); err != nil {
			return err
		}
	}
}
