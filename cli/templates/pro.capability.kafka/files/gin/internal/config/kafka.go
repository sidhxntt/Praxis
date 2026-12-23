package config

import "time"

// Kafka is the event broker (kafka).
type Kafka struct {
	Brokers  []string
	Topic    string
	GroupID  string
	ClientID string
	Username string
	Password string
	TLS      bool
	Timeout  time.Duration
}

func (r *reader) kafka(production bool) Kafka {
	kafka := Kafka{
		Brokers:  r.List("KAFKA_BROKERS"),
		Topic:    r.String("KAFKA_TOPIC", "application-events"),
		GroupID:  r.String("KAFKA_GROUP_ID", "{{projectName}}"),
		ClientID: r.String("KAFKA_CLIENT_ID", "{{projectName}}"),
		Username: r.String("KAFKA_USERNAME", ""),
		Password: r.String("KAFKA_PASSWORD", ""),
		TLS:      r.Boolean("KAFKA_TLS", false),
		Timeout:  r.milliseconds("KAFKA_TIMEOUT_MS", 10_000, 1),
	}
	switch {
	case len(kafka.Brokers) == 0 && production:
		r.fail("KAFKA_BROKERS", "is required in production")
	case len(kafka.Brokers) == 0:
		// The Compose Redpanda's external listener.
		kafka.Brokers = []string{"localhost:19092"}
	}
	if (kafka.Username == "") != (kafka.Password == "") {
		r.fail("KAFKA_USERNAME", "and KAFKA_PASSWORD must be set together")
	}
	if production && kafka.Username != "" && !kafka.TLS {
		r.fail("KAFKA_TLS", "must be true in production when SASL credentials are set, so they never cross the network in clear text")
	}
	return kafka
}
