// Package realtime is WebSocket rooms (realtime): every message a client sends to
// /ws/v1/rooms/<room> reaches every client in that room, on every API instance,
// through Redis pub/sub (channel room.<room>). Rooms are public broadcast channels:
// anyone WEBSOCKET_ORIGINS allows can join one. Add an authorization check in
// handler.join before websocket.Accept for private rooms.
package realtime

import (
	"context"
	"net/http"
	"regexp"
	"unicode/utf8"

	"github.com/coder/websocket"
	"github.com/gin-gonic/gin"

	httpx "example.com/{{projectName}}/internal/http"
)

// RoomsPath is the route, outside /api/v1 because it is not a REST resource.
const RoomsPath = "/ws/v1/rooms/:room"

var roomPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

const maxMessageBytes = 4096

type handler struct {
	hub     Hub
	origins []string
}

// join upgrades the request and pumps messages both ways until either side ends.
func (h handler) join(c *gin.Context) {
	room := c.Param("room")
	if !roomPattern.MatchString(room) {
		httpx.Fail(c, httpx.BadRequest("invalid_room", "A room name is 1 to 64 letters, digits, - or _."))
		return
	}
	if c.GetHeader("Upgrade") == "" {
		httpx.Fail(c, httpx.NewError(http.StatusUpgradeRequired, "upgrade_required", "Open this path as a WebSocket."))
		return
	}
	conn, err := websocket.Accept(c.Writer, c.Request, &websocket.AcceptOptions{OriginPatterns: h.origins})
	if err != nil {
		// Accept has answered the request (403 for a foreign origin).
		return
	}
	c.Abort()
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(maxMessageBytes)
	ctx, cancel := context.WithCancel(c.Request.Context())
	defer cancel()
	subscription, err := h.hub.Subscribe(ctx, room)
	if err != nil {
		_ = conn.Close(websocket.StatusInternalError, "realtime unavailable")
		return
	}
	defer func() { _ = subscription.Close() }()

	// Both pumps stop when ctx is cancelled, so neither goroutine outlives the handler.
	stopped := make(chan struct{}, 2)
	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case message, ok := <-subscription.Messages():
				if !ok || conn.Write(ctx, websocket.MessageText, message) != nil {
					stopped <- struct{}{}
					return
				}
			}
		}
	}()
	go func() {
		for {
			kind, payload, err := conn.Read(ctx)
			if err != nil {
				stopped <- struct{}{}
				return
			}
			if kind != websocket.MessageText || len(payload) == 0 || !utf8.Valid(payload) {
				_ = conn.Close(websocket.StatusUnsupportedData, "text messages only")
				stopped <- struct{}{}
				return
			}
			if err := h.hub.Publish(ctx, room, payload); err != nil {
				stopped <- struct{}{}
				return
			}
		}
	}()
	select {
	case <-stopped:
	case <-ctx.Done():
	}
	_ = conn.Close(websocket.StatusNormalClosure, "")
}
