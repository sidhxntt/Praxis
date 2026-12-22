package realtime

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

type nopHub struct{}

func (nopHub) Subscribe(context.Context, string) (Subscription, error) { return nil, context.Canceled }
func (nopHub) Publish(context.Context, string, []byte) error           { return nil }

func serve(t *testing.T, path string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		c.Next()
		if last := c.Errors.Last(); last != nil && !c.Writer.Written() {
			c.Status(http.StatusTeapot) // the real engine's error middleware writes the envelope
		}
	})
	Register(engine, nopHub{}, nil)
	request := httptest.NewRequest(http.MethodGet, path, nil)
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	return recorder
}

func TestRoomNamesAreValidated(t *testing.T) {
	if code := serve(t, "/ws/v1/rooms/bad.room!", nil).Code; code != http.StatusTeapot {
		t.Errorf("an invalid room answered %d", code)
	}
}

func TestAPlainRequestIsNotUpgraded(t *testing.T) {
	if code := serve(t, "/ws/v1/rooms/lobby", nil).Code; code != http.StatusTeapot {
		t.Errorf("a plain GET answered %d", code)
	}
}

func TestAForeignOriginIsRefused(t *testing.T) {
	recorder := serve(t, "/ws/v1/rooms/lobby", map[string]string{
		"Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13",
		"Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Origin": "https://foreign.example",
	})
	if recorder.Code != http.StatusForbidden {
		t.Errorf("a foreign origin answered %d", recorder.Code)
	}
}
