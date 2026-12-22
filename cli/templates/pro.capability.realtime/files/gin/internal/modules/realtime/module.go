package realtime

import (
	"context"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

// Hub fans a room's messages out to every subscriber on every instance.
type Hub interface {
	Subscribe(ctx context.Context, room string) (Subscription, error)
	Publish(ctx context.Context, room string, payload []byte) error
}

// Subscription is one client's membership of a room.
type Subscription interface {
	Messages() <-chan []byte
	Close() error
}

// Register mounts the rooms route on the engine (cmd/api/routes.go).
func Register(engine *gin.Engine, hub Hub, origins []string) {
	engine.GET(RoomsPath, handler{hub: hub, origins: origins}.join)
}

// NewRedisHub is the Hub over Redis pub/sub (the redis-cache adapter's client).
func NewRedisHub(client *redis.Client) Hub { return redisHub{client: client} }

type redisHub struct{ client *redis.Client }

func channel(room string) string { return "room." + room }

func (h redisHub) Subscribe(ctx context.Context, room string) (Subscription, error) {
	pubsub := h.client.Subscribe(ctx, channel(room))
	if _, err := pubsub.Receive(ctx); err != nil {
		_ = pubsub.Close()
		return nil, err
	}
	messages := make(chan []byte)
	go func() {
		defer close(messages)
		for message := range pubsub.Channel() {
			select {
			case messages <- []byte(message.Payload):
			case <-ctx.Done():
				return
			}
		}
	}()
	return redisSubscription{pubsub: pubsub, messages: messages}, nil
}

func (h redisHub) Publish(ctx context.Context, room string, payload []byte) error {
	return h.client.Publish(ctx, channel(room), payload).Err()
}

type redisSubscription struct {
	pubsub   *redis.PubSub
	messages chan []byte
}

func (s redisSubscription) Messages() <-chan []byte { return s.messages }
func (s redisSubscription) Close() error            { return s.pubsub.Close() }
