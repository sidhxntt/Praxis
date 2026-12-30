// Package fees calculates what a late tool costs.
package fees

import "time"

// Grace is how late a tool may be for nothing.
const Grace = 12 * time.Hour

// Late is the fee in cents: the daily fee for each day begun after the grace time, and at most thirty of them.
func Late(due, now time.Time, daily int) int {
	late := now.Sub(due) - Grace
	if late <= 0 {
		return 0
	}
	days := int(late/(24*time.Hour)) + 1
	if days > 30 {
		days = 30
	}
	return days * daily
}
