// Package heartbeat lets a container health check tell that a worker or scheduler
// process is alive: the process touches a file every few seconds, and
// `<process> healthcheck` checks it is fresh.
package heartbeat

import (
	"context"
	"os"
	"path/filepath"
	"time"
)

// Interval is how often the file is touched; a heartbeat older than three intervals is stale.
const Interval = 5 * time.Second

// File is where the process named name keeps its heartbeat.
func File(name string) string { return filepath.Join(os.TempDir(), name+".heartbeat") }

// Run touches the file until ctx ends.
func Run(ctx context.Context, name string) {
	path := File(name)
	touch := func() {
		now := time.Now()
		if err := os.Chtimes(path, now, now); err != nil {
			_ = os.WriteFile(path, nil, 0o600)
		}
	}
	touch()
	ticker := time.NewTicker(Interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			_ = os.Remove(path)
			return
		case <-ticker.C:
			touch()
		}
	}
}

// Check is the health check's exit code: 0 while the heartbeat is fresh.
func Check(name string) int {
	info, err := os.Stat(File(name))
	if err != nil || time.Since(info.ModTime()) > 3*Interval {
		return 1
	}
	return 0
}
