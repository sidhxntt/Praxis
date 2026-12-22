// Package flags evaluates feature flags through OpenFeature (feature-flags). Start
// installs an in-memory provider built from FEATURE_FLAGS. To manage flags in a
// service (flagd, LaunchDarkly, Unleash, ...), install that vendor's OpenFeature
// provider in Start; callers do not change.
package flags

import (
	"context"

	"github.com/open-feature/go-sdk/openfeature"
	"github.com/open-feature/go-sdk/openfeature/memprovider"
)

// Flags is the process-wide flag client.
type Flags struct {
	values map[string]bool
	client *openfeature.Client
}

// New returns the adapter for the parsed FEATURE_FLAGS; it does no I/O.
func New(values map[string]bool) *Flags {
	return &Flags{values: values, client: openfeature.NewClient("{{projectName}}")}
}

// Name implements lifecycle.Component.
func (f *Flags) Name() string { return "feature-flags" }

// Start installs the provider.
func (f *Flags) Start(ctx context.Context) error {
	definitions := map[string]memprovider.InMemoryFlag{}
	for name, enabled := range f.values {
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
	return openfeature.SetProviderWithContextAndWait(ctx, memprovider.NewInMemoryProvider(definitions))
}

// Stop shuts the provider down.
func (f *Flags) Stop(ctx context.Context) error {
	return openfeature.ShutdownWithContext(ctx)
}

// Enabled returns the flag's value for subject, or fallback when the flag is unknown.
func (f *Flags) Enabled(ctx context.Context, key string, fallback bool, subject string) (bool, error) {
	return f.client.BooleanValue(ctx, key, fallback, openfeature.NewEvaluationContext(subject, map[string]any{}))
}
