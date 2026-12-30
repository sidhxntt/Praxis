package httpx

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/platform/idempotency"
)

func testConfig(t *testing.T, env map[string]string) config.Config {
	t.Helper()
	cfg, err := config.Load(func(key string) string { return env[key] })
	require.NoError(t, err)
	return cfg
}

type fixture struct {
	engine *gin.Engine
	health *Health
	store  *memoryStore
	calls  int
}

func newFixture(t *testing.T, env map[string]string) *fixture {
	t.Helper()
	cfg := testConfig(t, env)
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	f := &fixture{health: NewHealth(log, time.Second), store: newMemoryStore()}
	engine, err := New(Options{Config: cfg, Log: log, Health: f.health, Idempotency: f.store})
	require.NoError(t, err)
	api := engine.Group(APIPrefix)
	api.GET("/things", func(c *gin.Context) {
		page, err := ParsePage(c)
		if err != nil {
			Fail(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"limit": page.Limit})
	})
	api.POST("/things", func(c *gin.Context) {
		f.calls++
		var body struct {
			Name string `json:"name" binding:"required,max=10"`
		}
		if err := BindJSON(c, &body); err != nil {
			Fail(c, err)
			return
		}
		if body.Name == "crash" {
			Fail(c, errors.New("database exploded"))
			return
		}
		c.JSON(http.StatusCreated, gin.H{"name": body.Name, "call": f.calls})
	})
	api.GET("/panic", func(*gin.Context) { panic("boom") })
	f.engine = engine
	return f
}

func (f *fixture) do(method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	request := httptest.NewRequest(method, path, reader)
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	recorder := httptest.NewRecorder()
	f.engine.ServeHTTP(recorder, request)
	return recorder
}

func envelope(t *testing.T, recorder *httptest.ResponseRecorder) EnvelopeBody {
	t.Helper()
	var body Envelope
	require.NoError(t, json.Unmarshal(recorder.Body.Bytes(), &body), recorder.Body.String())
	return body.Error
}

func TestHealthProbes(t *testing.T) {
	f := newFixture(t, nil)
	live := f.do(http.MethodGet, LivePath, "", nil)
	require.Equal(t, http.StatusOK, live.Code)
	require.JSONEq(t, `{"status":"ok"}`, live.Body.String())
	require.Equal(t, "no-store", live.Header().Get("Cache-Control"))

	require.Equal(t, http.StatusServiceUnavailable, f.do(http.MethodGet, ReadyPath, "", nil).Code)
	require.Equal(t, http.StatusServiceUnavailable, f.do(http.MethodGet, StartupPath, "", nil).Code)
	f.health.MarkStarted()
	ready := f.do(http.MethodGet, ReadyPath, "", nil)
	require.Equal(t, http.StatusOK, ready.Code)
	require.JSONEq(t, `{"status":"ready"}`, ready.Body.String())
	require.JSONEq(t, `{"status":"ready"}`, f.do(http.MethodGet, StartupPath, "", nil).Body.String())

	f.health.Add(Check{Name: "database", Run: func(context.Context) error { return errors.New("down") }})
	unready := f.do(http.MethodGet, ReadyPath, "", nil)
	require.Equal(t, http.StatusServiceUnavailable, unready.Code)
	require.JSONEq(t, `{"status":"unavailable"}`, unready.Body.String())

	// Paths match exactly: no trailing-slash redirect.
	require.Equal(t, http.StatusNotFound, f.do(http.MethodGet, LivePath+"/", "", nil).Code)
}

func TestShutdownMakesReadinessFail(t *testing.T) {
	f := newFixture(t, nil)
	f.health.MarkStarted()
	f.health.MarkShuttingDown()
	require.Equal(t, http.StatusServiceUnavailable, f.do(http.MethodGet, ReadyPath, "", nil).Code)
	require.Equal(t, http.StatusOK, f.do(http.MethodGet, LivePath, "", nil).Code)
}

func TestUnknownRoutesUseTheEnvelope(t *testing.T) {
	f := newFixture(t, nil)
	recorder := f.do(http.MethodGet, "/missing", "", nil)
	require.Equal(t, http.StatusNotFound, recorder.Code)
	body := envelope(t, recorder)
	require.Equal(t, "route_not_found", body.Code)
	require.Equal(t, http.StatusNotFound, body.Status)
	require.Equal(t, recorder.Header().Get(RequestIDHeader), body.RequestID)
	require.NotContains(t, recorder.Body.String(), `"details"`)
}

func TestRequestIDFromUntrustedPeersIsReplaced(t *testing.T) {
	f := newFixture(t, nil)
	recorder := f.do(http.MethodGet, APIPrefix+"/things", "", map[string]string{RequestIDHeader: "client-chosen"})
	require.NotEqual(t, "client-chosen", recorder.Header().Get(RequestIDHeader))
	require.Regexp(t, `^[0-9a-f-]{36}$`, recorder.Header().Get(RequestIDHeader))

	trusted := newFixture(t, map[string]string{"TRUSTED_PROXIES": "192.0.2.0/24"})
	recorder = trusted.do(http.MethodGet, APIPrefix+"/things", "", map[string]string{RequestIDHeader: "from-the-proxy"})
	require.Equal(t, "from-the-proxy", recorder.Header().Get(RequestIDHeader))
}

func TestSecurityHeaders(t *testing.T) {
	recorder := newFixture(t, nil).do(http.MethodGet, APIPrefix+"/things", "", nil)
	require.Equal(t, "nosniff", recorder.Header().Get("X-Content-Type-Options"))
	require.Equal(t, "DENY", recorder.Header().Get("X-Frame-Options"))
	require.Equal(t, "no-referrer", recorder.Header().Get("Referrer-Policy"))
	require.Empty(t, recorder.Header().Get("Strict-Transport-Security"))

	// Production's headers: the development config with the production switch on, so the
	// test needs none of the variables production requires.
	cfg := testConfig(t, nil)
	cfg.IsProduction = true
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	engine, err := New(Options{Config: cfg, Log: log, Health: NewHealth(log, time.Second)})
	require.NoError(t, err)
	production := httptest.NewRecorder()
	engine.ServeHTTP(production, httptest.NewRequest(http.MethodGet, "/missing", nil))
	require.Equal(t, "max-age=31536000; includeSubDomains", production.Header().Get("Strict-Transport-Security"))
	require.Equal(t, "route_not_found", envelope(t, production).Code)
}

func TestCORSAllowList(t *testing.T) {
	f := newFixture(t, map[string]string{"CORS_ORIGIN": "https://app.example.com"})
	allowed := f.do(http.MethodOptions, APIPrefix+"/things", "", map[string]string{"Origin": "https://app.example.com", "Access-Control-Request-Method": "POST"})
	require.Equal(t, http.StatusNoContent, allowed.Code)
	require.Equal(t, "https://app.example.com", allowed.Header().Get("Access-Control-Allow-Origin"))
	require.Contains(t, allowed.Header().Get("Access-Control-Allow-Headers"), "Idempotency-Key")
	refused := f.do(http.MethodGet, APIPrefix+"/things", "", map[string]string{"Origin": "https://evil.example.com"})
	require.Empty(t, refused.Header().Get("Access-Control-Allow-Origin"))
	sameOrigin := newFixture(t, nil).do(http.MethodGet, APIPrefix+"/things", "", map[string]string{"Origin": "https://app.example.com"})
	require.Empty(t, sameOrigin.Header().Get("Access-Control-Allow-Origin"))
}

func TestBodyLimitAndValidation(t *testing.T) {
	f := newFixture(t, map[string]string{"HTTP_BODY_LIMIT_BYTES": "64"})
	tooLarge := f.do(http.MethodPost, APIPrefix+"/things", `{"name":"`+strings.Repeat("x", 100)+`"}`, nil)
	require.Equal(t, http.StatusRequestEntityTooLarge, tooLarge.Code)
	require.Equal(t, "payload_too_large", envelope(t, tooLarge).Code)

	malformed := f.do(http.MethodPost, APIPrefix+"/things", `{"name":`, nil)
	require.Equal(t, http.StatusBadRequest, malformed.Code)
	require.Equal(t, "invalid_json", envelope(t, malformed).Code)

	invalid := f.do(http.MethodPost, APIPrefix+"/things", `{"name":""}`, nil)
	require.Equal(t, http.StatusUnprocessableEntity, invalid.Code)
	body := envelope(t, invalid)
	require.Equal(t, "validation_failed", body.Code)
	require.Equal(t, []string{"Is required."}, body.Details["name"])

	unknown := f.do(http.MethodPost, APIPrefix+"/things", `{"name":"a","admin":true}`, nil)
	require.Equal(t, http.StatusUnprocessableEntity, unknown.Code)
	require.Contains(t, envelope(t, unknown).Details, "admin")
}

func TestRateLimits(t *testing.T) {
	f := newFixture(t, map[string]string{"RATE_LIMIT_MAX": "2"})
	require.Equal(t, http.StatusOK, f.do(http.MethodGet, APIPrefix+"/things", "", nil).Code)
	second := f.do(http.MethodGet, APIPrefix+"/things", "", nil)
	require.Equal(t, `"global";q=2;w=60`, second.Header().Get("RateLimit-Policy"))
	limited := f.do(http.MethodGet, APIPrefix+"/things", "", nil)
	require.Equal(t, http.StatusTooManyRequests, limited.Code)
	require.Equal(t, "rate_limited", envelope(t, limited).Code)
	require.NotEmpty(t, limited.Header().Get("Retry-After"))
	// The probes are never rate limited.
	require.Equal(t, http.StatusOK, f.do(http.MethodGet, LivePath, "", nil).Code)

	auth := newFixture(t, map[string]string{"AUTH_RATE_LIMIT_MAX": "1"})
	require.Equal(t, http.StatusNotFound, auth.do(http.MethodPost, AuthPrefix+"/login", "", nil).Code)
	require.Equal(t, http.StatusTooManyRequests, auth.do(http.MethodPost, AuthPrefix+"/login", "", nil).Code)
	require.Equal(t, http.StatusOK, auth.do(http.MethodGet, APIPrefix+"/things", "", nil).Code)
}

func TestPanicsBecomeTheEnvelope(t *testing.T) {
	recorder := newFixture(t, nil).do(http.MethodGet, APIPrefix+"/panic", "", nil)
	require.Equal(t, http.StatusInternalServerError, recorder.Code)
	require.Equal(t, "internal_error", envelope(t, recorder).Code)
}

func TestInternalErrorsHideTheirMessageInProduction(t *testing.T) {
	require.Equal(t, internalMessage, toError(errors.New("secret detail"), false).Message)
	require.Equal(t, "secret detail", toError(errors.New("secret detail"), true).Message)
}

func TestPagination(t *testing.T) {
	f := newFixture(t, nil)
	require.JSONEq(t, `{"limit":20}`, f.do(http.MethodGet, APIPrefix+"/things", "", nil).Body.String())
	require.JSONEq(t, `{"limit":5}`, f.do(http.MethodGet, APIPrefix+"/things?limit=5", "", nil).Body.String())
	require.Equal(t, http.StatusUnprocessableEntity, f.do(http.MethodGet, APIPrefix+"/things?limit=500", "", nil).Code)

	type cursor struct {
		ID string `json:"id"`
	}
	page := NewPage([]cursor{{"a"}, {"b"}, {"c"}}, 2, func(row cursor) any { return row })
	require.Len(t, page.Items, 2)
	require.NotNil(t, page.NextCursor)
	var decoded cursor
	require.NoError(t, DecodeCursor(*page.NextCursor, &decoded))
	require.Equal(t, "b", decoded.ID)
	require.Error(t, DecodeCursor("not-a-cursor!", &decoded))
	last := NewPage([]cursor{{"a"}}, 2, func(row cursor) any { return row })
	require.Nil(t, last.NextCursor)
}

func TestIdempotency(t *testing.T) {
	f := newFixture(t, nil)
	// A readable key: a random-looking one matches gitleaks' generic API key rule.
	key := map[string]string{IdempotencyKeyHeader: "create-thing-a"}
	first := f.do(http.MethodPost, APIPrefix+"/things", `{"name":"a"}`, key)
	require.Equal(t, http.StatusCreated, first.Code)
	replay := f.do(http.MethodPost, APIPrefix+"/things", `{ "name" : "a" }`, key)
	require.Equal(t, http.StatusCreated, replay.Code)
	require.Equal(t, "true", replay.Header().Get(ReplayedHeader))
	require.JSONEq(t, first.Body.String(), replay.Body.String())
	require.Equal(t, 1, f.calls, "the handler ran twice")

	mismatch := f.do(http.MethodPost, APIPrefix+"/things", `{"name":"b"}`, key)
	require.Equal(t, http.StatusConflict, mismatch.Code)
	require.Equal(t, "idempotency_key_reused", envelope(t, mismatch).Code)

	f.store.hold("held", Fingerprint(http.MethodPost, APIPrefix+"/things", []byte(`{"name":"c"}`)))
	busy := f.do(http.MethodPost, APIPrefix+"/things", `{"name":"c"}`, map[string]string{IdempotencyKeyHeader: "held"})
	require.Equal(t, http.StatusConflict, busy.Code)
	require.Equal(t, "idempotency_request_in_progress", envelope(t, busy).Code)
	require.Equal(t, "1", busy.Header().Get("Retry-After"))

	crash := map[string]string{IdempotencyKeyHeader: "crash-key"}
	require.Equal(t, http.StatusInternalServerError, f.do(http.MethodPost, APIPrefix+"/things", `{"name":"crash"}`, crash).Code)
	require.Equal(t, http.StatusInternalServerError, f.do(http.MethodPost, APIPrefix+"/things", `{"name":"crash"}`, crash).Code)
	require.Equal(t, 3, f.calls, "a 5xx was replayed instead of run again")

	// Sign-in is checked on the route, after this middleware, so the credentials keep the answers apart.
	calls := f.calls
	for _, credentials := range []map[string]string{{"Authorization": "Bearer ada"}, {"Authorization": "Bearer grace"}, {"Cookie": "session=ada"}} {
		credentials[IdempotencyKeyHeader] = "create-thing-a"
		require.Empty(t, f.do(http.MethodPost, APIPrefix+"/things", `{"name":"a"}`, credentials).Header().Get(ReplayedHeader))
		require.Equal(t, "true", f.do(http.MethodPost, APIPrefix+"/things", `{"name":"a"}`, credentials).Header().Get(ReplayedHeader))
	}
	require.Equal(t, calls+3, f.calls, "one caller got the answer to another")

	invalid := f.do(http.MethodPost, APIPrefix+"/things", `{"name":"a"}`, map[string]string{IdempotencyKeyHeader: "has spaces"})
	require.Equal(t, "invalid_idempotency_key", envelope(t, invalid).Code)
	require.Equal(t, http.StatusCreated, f.do(http.MethodPost, APIPrefix+"/things", `{"name":"a"}`, nil).Code)
}

// memoryStore is an idempotency.Store in memory, with the Postgres store's rules.
type memoryStore struct {
	mu      sync.Mutex
	records map[string]*memoryRecord
}

type memoryRecord struct {
	fingerprint string
	done        bool
	response    idempotency.Response
}

func newMemoryStore() *memoryStore { return &memoryStore{records: map[string]*memoryRecord{}} }

func (s *memoryStore) hold(key, fingerprint string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.records["anonymous/"+key] = &memoryRecord{fingerprint: fingerprint}
}

func (s *memoryStore) Begin(_ context.Context, claim idempotency.Claim, _, _ time.Duration) (idempotency.Outcome, idempotency.Response, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	record, ok := s.records[claim.Scope+"/"+claim.Key]
	switch {
	case !ok:
		s.records[claim.Scope+"/"+claim.Key] = &memoryRecord{fingerprint: claim.Fingerprint}
		return idempotency.Started, idempotency.Response{}, nil
	case record.fingerprint != claim.Fingerprint:
		return idempotency.Mismatch, idempotency.Response{}, nil
	case !record.done:
		return idempotency.InProgress, idempotency.Response{}, nil
	}
	return idempotency.Replay, record.response, nil
}

func (s *memoryStore) Complete(_ context.Context, claim idempotency.Claim, response idempotency.Response) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if record, ok := s.records[claim.Scope+"/"+claim.Key]; ok && record.fingerprint == claim.Fingerprint {
		record.done, record.response = true, response
	}
	return nil
}

func (s *memoryStore) Release(_ context.Context, claim idempotency.Claim) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if record, ok := s.records[claim.Scope+"/"+claim.Key]; ok && !record.done {
		delete(s.records, claim.Scope+"/"+claim.Key)
	}
	return nil
}
