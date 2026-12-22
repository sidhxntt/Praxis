package config

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var flagName = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

// ParseFeatureFlags turns FEATURE_FLAGS ("new-checkout=true,beta-search=false") into flag values.
func ParseFeatureFlags(raw string) (map[string]bool, error) {
	flags := map[string]bool{}
	for _, item := range strings.Split(raw, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		name, value, found := strings.Cut(item, "=")
		name = strings.TrimSpace(name)
		if !found || !flagName.MatchString(name) {
			return nil, fmt.Errorf("has the entry %q, which must look like name=true", item)
		}
		enabled, err := strconv.ParseBool(strings.TrimSpace(value))
		if err != nil {
			return nil, fmt.Errorf("has the entry %q, which needs a true or false value", item)
		}
		flags[name] = enabled
	}
	return flags, nil
}

func (r *reader) featureFlags() map[string]bool {
	flags, err := ParseFeatureFlags(r.String("FEATURE_FLAGS", ""))
	if err != nil {
		r.fail("FEATURE_FLAGS", err.Error())
	}
	return flags
}
