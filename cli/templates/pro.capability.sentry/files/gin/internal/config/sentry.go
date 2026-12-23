package config

import (
	"net/url"
	"strconv"
)

// Sentry is error reporting (sentry). An empty DSN reports nothing.
type Sentry struct {
	DSN              string
	Environment      string
	TracesSampleRate float64
}

func (r *reader) sentry(environment string) Sentry {
	sentry := Sentry{DSN: r.String("SENTRY_DSN", ""), Environment: environment}
	raw := r.String("SENTRY_TRACES_SAMPLE_RATE", "0")
	rate, err := strconv.ParseFloat(raw, 64)
	if err != nil || rate < 0 || rate > 1 {
		r.fail("SENTRY_TRACES_SAMPLE_RATE", "must be a number from 0 to 1")
	}
	sentry.TracesSampleRate = rate
	if sentry.DSN != "" {
		parsed, err := url.Parse(sentry.DSN)
		switch {
		case err != nil || parsed.User == nil || parsed.Host == "":
			r.fail("SENTRY_DSN", "must be a DSN such as https://<key>@o0.ingest.sentry.io/<project>")
		case environment == "production" && parsed.Scheme != "https":
			r.fail("SENTRY_DSN", "must use https in production")
		}
	}
	return sentry
}
