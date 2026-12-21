package httpserver

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

// Rooms are public broadcast channels: anyone allowed by WEBSOCKET_ORIGINS can join one. Add an
// authorization check in realtimeHandler before websocket.Accept for private rooms.
var roomPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

const maxMessageBytes = 4096

func registerRealtimeRoute(router *gin.Engine) error {
	options, err := redis.ParseURL(environmentValue("REDIS_URL", "redis://localhost:6379/0"))
	if err != nil {
		return fmt.Errorf("parse REDIS_URL for realtime: %w", err)
	}
	// One pooled client serves every connection; each subscription holds its own connection.
	client := redis.NewClient(options)
	origins := strings.Split(environmentValue("WEBSOCKET_ORIGINS", "localhost:8080"), ",")
	router.GET("/ws/v1/rooms/:room", func(c *gin.Context) {
		realtimeHandler(c, client, origins)
	})
	return nil
}

func realtimeHandler(c *gin.Context, client *redis.Client, origins []string) {
	room := c.Param("room")
	if !roomPattern.MatchString(room) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room"})
		return
	}
	conn, err := websocket.Accept(c.Writer, c.Request, &websocket.AcceptOptions{OriginPatterns: origins})
	if err != nil {
		return
	}
	// Close errors are ignored on purpose: the connection is going away either way.
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(maxMessageBytes)
	ctx, cancel := context.WithCancel(c.Request.Context())
	defer cancel()
	channel := "room." + room
	subscription := client.Subscribe(ctx, channel)
	defer func() { _ = subscription.Close() }()
	if _, err := subscription.Receive(ctx); err != nil {
		_ = conn.Close(websocket.StatusInternalError, "realtime unavailable")
		return
	}

	// Both pumps stop when ctx is cancelled, so neither goroutine can outlive the handler. A pump
	// signals stopped when its side of the connection ends, and the handler then closes the socket.
	stopped := make(chan struct{}, 2)
	go func() {
		messages := subscription.Channel()
		for {
			select {
			case <-ctx.Done():
				return
			case message, ok := <-messages:
				if !ok {
					stopped <- struct{}{}
					return
				}
				if err := conn.Write(ctx, websocket.MessageText, []byte(message.Payload)); err != nil {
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
			if err := client.Publish(ctx, channel, payload).Err(); err != nil {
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

func environmentValue(key string, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
