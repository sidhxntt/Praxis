package loans

import (
	"testing"
	"time"
)

func TestLate(t *testing.T) {
	due := time.Date(2026, 3, 1, 12, 0, 0, 0, time.UTC)
	for hours, want := range map[int]int{0: 0, 12: 0, 13: 50, 37: 100, 24 * 90: 1500} {
		if got := Late(due, due.Add(time.Duration(hours)*time.Hour), 50); got != want {
			t.Errorf("%d hours late cost %d, want %d", hours, got, want)
		}
	}
}
