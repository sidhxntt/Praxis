// Package lifecycle starts the platform adapters (database, cache, queue, broker,
// ...) in registration order before the API takes traffic, and stops them in
// reverse order after it has drained, each within a timeout.
package lifecycle

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"
)

// Component is an adapter the lifecycle starts and stops.
type Component interface {
	Name() string
	Start(context.Context) error
	Stop(context.Context) error
}

// Func adapts two functions to a Component; either may be nil.
func Func(name string, start, stop func(context.Context) error) Component {
	return funcComponent{name: name, start: start, stop: stop}
}

type funcComponent struct {
	name        string
	start, stop func(context.Context) error
}

func (f funcComponent) Name() string { return f.name }

func (f funcComponent) Start(ctx context.Context) error {
	if f.start == nil {
		return nil
	}
	return f.start(ctx)
}

func (f funcComponent) Stop(ctx context.Context) error {
	if f.stop == nil {
		return nil
	}
	return f.stop(ctx)
}

// Lifecycle is the registry. It is safe to call Stop more than once, and from
// another goroutine while Start runs: Stop waits for Start to settle.
type Lifecycle struct {
	log         *slog.Logger
	taskTimeout time.Duration

	mu         sync.Mutex
	components []Component
	started    []Component
	starting   bool
	stopping   bool
	startDone  chan struct{}
	stopOnce   sync.Once
	stopErr    error
}

// New returns an empty lifecycle; taskTimeout bounds each Start and Stop.
func New(log *slog.Logger, taskTimeout time.Duration) *Lifecycle {
	return &Lifecycle{log: log, taskTimeout: taskTimeout, startDone: make(chan struct{})}
}

// Register adds a component and returns it. Components start in registration
// order and stop in reverse. Registering after Start is a programming error.
func Register[T Component](l *Lifecycle, component T) T {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.starting {
		panic(fmt.Sprintf("lifecycle: cannot register %s after the lifecycle has started", component.Name()))
	}
	for _, existing := range l.components {
		if existing.Name() == component.Name() {
			panic(fmt.Sprintf("lifecycle: a component named %s is already registered", component.Name()))
		}
	}
	l.components = append(l.components, component)
	return component
}

// Start starts every component once. When one fails, the started ones are
// stopped and the error is returned.
func (l *Lifecycle) Start(ctx context.Context) error {
	l.mu.Lock()
	if l.starting {
		l.mu.Unlock()
		return errors.New("lifecycle: already started")
	}
	l.starting = true
	components := append([]Component(nil), l.components...)
	l.mu.Unlock()
	defer close(l.startDone)

	for _, component := range components {
		if l.isStopping() {
			return nil
		}
		begun := time.Now()
		if err := l.within(ctx, component.Start); err != nil {
			l.log.Error("component failed to start", "component", component.Name(), "error", err)
			_ = l.stopStarted(context.WithoutCancel(ctx))
			return fmt.Errorf("start %s: %w", component.Name(), err)
		}
		l.mu.Lock()
		l.started = append(l.started, component)
		l.mu.Unlock()
		l.log.Info("component started", "component", component.Name(), "duration_ms", time.Since(begun).Milliseconds())
	}
	return nil
}

// Stop stops every started component once, in reverse order, each within the
// task timeout. Later calls return the first call's result.
func (l *Lifecycle) Stop(ctx context.Context) error {
	l.stopOnce.Do(func() {
		l.mu.Lock()
		l.stopping = true
		started := l.starting
		l.mu.Unlock()
		if started {
			// A stop during start waits for start to settle, so nothing is left half-open.
			<-l.startDone
		}
		l.stopErr = l.stopStarted(ctx)
	})
	return l.stopErr
}

func (l *Lifecycle) isStopping() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.stopping
}

func (l *Lifecycle) stopStarted(ctx context.Context) error {
	l.mu.Lock()
	started := l.started
	l.started = nil
	l.mu.Unlock()
	var failures []error
	for index := len(started) - 1; index >= 0; index-- {
		component := started[index]
		begun := time.Now()
		if err := l.within(ctx, component.Stop); err != nil {
			failures = append(failures, fmt.Errorf("stop %s: %w", component.Name(), err))
			l.log.Error("component failed to stop", "component", component.Name(), "error", err)
			continue
		}
		l.log.Info("component stopped", "component", component.Name(), "duration_ms", time.Since(begun).Milliseconds())
	}
	return errors.Join(failures...)
}

// within runs task with the task timeout; a task that ignores its context still
// counts as failed when the timeout passes.
func (l *Lifecycle) within(ctx context.Context, task func(context.Context) error) error {
	ctx, cancel := context.WithTimeout(ctx, l.taskTimeout)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- task(ctx) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		return fmt.Errorf("did not finish within %s: %w", l.taskTimeout, ctx.Err())
	}
}
