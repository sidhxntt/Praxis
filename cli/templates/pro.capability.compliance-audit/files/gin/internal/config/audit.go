package config

// Audit is how long audit events must be kept (compliance-audit).
type Audit struct {
	RetentionDays int
}

func (r *reader) audit(production bool) Audit {
	days := r.integer("AUDIT_RETENTION_DAYS", 365, 1, 36_500)
	if production && days < 90 {
		r.fail("AUDIT_RETENTION_DAYS", "must be at least 90 in production")
	}
	return Audit{RetentionDays: days}
}
