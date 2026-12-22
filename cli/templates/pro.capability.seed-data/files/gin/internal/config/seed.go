package config

import "net/mail"

// Seed is what cmd/seed writes (seed-data).
type Seed struct {
	// MetadataValue is written to service_metadata under the key "seed".
	MetadataValue string
	// AdminEmail and AdminPassword create the first admin account once, when both are set
	// and the project has JWT auth.
	AdminEmail    string
	AdminPassword string
}

// LoadSeed reads the seed's variables and the database settings cmd/seed connects with.
func LoadSeed(getenv Getenv) (Seed, Database, error) {
	r := newReader(getenv)
	production := r.oneOf("APP_ENV", "development", "development", "test", "production") == "production"
	database := r.database(production)
	seed := Seed{
		MetadataValue: r.Required("SEED_METADATA_VALUE"),
		AdminEmail:    r.String("SEED_ADMIN_EMAIL", ""),
		AdminPassword: r.String("SEED_ADMIN_PASSWORD", ""),
	}
	if (seed.AdminEmail == "") != (seed.AdminPassword == "") {
		r.fail("SEED_ADMIN_EMAIL", "and SEED_ADMIN_PASSWORD must be set together")
	}
	if seed.AdminEmail != "" {
		if _, err := mail.ParseAddress(seed.AdminEmail); err != nil {
			r.fail("SEED_ADMIN_EMAIL", "must be an email address")
		}
	}
	if seed.AdminPassword != "" && len(seed.AdminPassword) < 12 {
		r.fail("SEED_ADMIN_PASSWORD", "must be at least 12 characters")
	}
	if r.err == nil && production {
		r.productionGuards()
	}
	return seed, database, r.err
}
