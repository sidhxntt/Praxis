package lifecycle

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"
)

type recorder struct{ events []string }

func (r *recorder) component(name string, startErr error) Component {
	return Func(name,
		func(context.Context) error { r.events = append(r.events, "start "+name); return startErr },
		func(context.Context) error { r.events = append(r.events, "stop "+name); return nil })
}

func quiet() *slog.Logger { return slog.New(slog.NewJSONHandler(io.Discard, nil)) }

func TestStartsInOrderAndStopsInReverse(t *testing.T) {
	events := &recorder{}
	lc := New(quiet(), time.Second)
	Register(lc, events.component("database", nil))
	Register(lc, events.component("cache", nil))
	if err := lc.Start(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := lc.Stop(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := lc.Stop(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(events.events, ", "); got != "start database, start cache, stop cache, stop database" {
		t.Errorf("events = %s", got)
	}
}

func TestAFailedStartStopsWhatStarted(t *testing.T) {
	events := &recorder{}
	lc := New(quiet(), time.Second)
	Register(lc, events.component("database", nil))
	Register(lc, events.component("cache", errors.New("refused")))
	Register(lc, events.component("queue", nil))
	if err := lc.Start(context.Background()); err == nil || !strings.Contains(err.Error(), "start cache") {
		t.Fatalf("err = %v", err)
	}
	if got := strings.Join(events.events, ", "); got != "start database, start cache, stop database" {
		t.Errorf("events = %s", got)
	}
}

func TestATaskThatHangsTimesOut(t *testing.T) {
	lc := New(quiet(), 50*time.Millisecond)
	Register(lc, Func("stuck", nil, func(ctx context.Context) error {
		time.Sleep(time.Second)
		return nil
	}))
	if err := lc.Start(context.Background()); err != nil {
		t.Fatal(err)
	}
	begun := time.Now()
	err := lc.Stop(context.Background())
	if err == nil || time.Since(begun) > 500*time.Millisecond {
		t.Errorf("stop returned %v after %s", err, time.Since(begun))
	}
}

func TestDuplicateNamesAreRefused(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Error("a second component with the same name was accepted")
		}
	}()
	lc := New(quiet(), time.Second)
	Register(lc, Func("database", nil, nil))
	Register(lc, Func("database", nil, nil))
}
