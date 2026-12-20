// Package flags evaluates feature flags through OpenFeature.
//
// Configure installs an in-memory provider built from FEATURE_FLAGS, a comma-separated list such
// as "new-checkout=true,beta-search=false". To manage flags in a service (flagd, LaunchDarkly,
// Unleash, ...), install that vendor's OpenFeature provider in Configure; callers do not change.
package flags

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"

	"github.com/open-feature/go-sdk/openfeature"
	"github.com/open-feature/go-sdk/openfeature/memprovider"
)

var flagName = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

type Client struct {
	client *openfeature.Client
}

// Configure parses FEATURE_FLAGS and installs it as the process-wide OpenFeature provider.
func Configure() error {
	definitions, err := Parse(os.Getenv("FEATURE_FLAGS"))
	if err != nil {
		return err
	}
	return openfeature.SetProviderAndWait(memprovider.NewInMemoryProvider(definitions))
}

// Parse turns "name=true,other=false" into in-memory flag definitions.
func Parse(raw string) (map[string]memprovider.InMemoryFlag, error) {
	definitions := map[string]memprovider.InMemoryFlag{}
	for _, item := range strings.Split(raw, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		name, value, found := strings.Cut(item, "=")
		name = strings.TrimSpace(name)
		if !found || !flagName.MatchString(name) {
			return nil, fmt.Errorf("FEATURE_FLAGS entry %q must look like name=true", item)
		}
		enabled, err := strconv.ParseBool(strings.TrimSpace(value))
		if err != nil {
			return nil, fmt.Errorf("FEATURE_FLAGS entry %q needs a true or false value", item)
		}
		variant := "off"
		if enabled {
			variant = "on"
		}
		definitions[name] = memprovider.InMemoryFlag{
			Key:            name,
			State:          memprovider.Enabled,
			DefaultVariant: variant,
			Variants:       map[string]any{"on": true, "off": false},
		}
	}
	return definitions, nil
}

func New() *Client {
	return &Client{client: openfeature.NewClient("{{projectName}}")}
}

// Enabled returns the flag value for subject, or fallback when the flag is unknown.
func (client *Client) Enabled(ctx context.Context, key string, fallback bool, subject string) (bool, error) {
	evaluationContext := openfeature.NewEvaluationContext(subject, map[string]any{})
	return client.client.BooleanValue(ctx, key, fallback, evaluationContext)
}
