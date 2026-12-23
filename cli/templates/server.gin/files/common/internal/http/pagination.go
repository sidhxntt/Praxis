package httpx

import (
	"encoding/base64"
	"encoding/json"
	"strconv"

	"github.com/gin-gonic/gin"
)

// Cursor pagination, the same on every Praxis stack: ?limit=&cursor= in,
// {"items": [...], "nextCursor": "..." | null} out. A cursor is opaque to clients:
// base64url JSON of whatever the repository needs to continue (the last row's
// created_at and id).
const (
	DefaultPageSize = 20
	MaxPageSize     = 100
)

// Page is one page of a list.
type Page[T any] struct {
	Items      []T     `json:"items"`
	NextCursor *string `json:"nextCursor"`
}

// PageRequest is what a list endpoint received.
type PageRequest struct {
	Limit int
	// Cursor is the raw cursor, empty for the first page; decode it with DecodeCursor.
	Cursor string
}

const invalidCursor = "The cursor is not valid. Use the nextCursor of the previous page."

// ParsePage reads limit and cursor from the query; invalid values are 422 validation_failed.
func ParsePage(c *gin.Context) (PageRequest, error) {
	request := PageRequest{Limit: DefaultPageSize, Cursor: c.Query("cursor")}
	if raw, ok := c.GetQuery("limit"); ok {
		limit, err := strconv.Atoi(raw)
		if err != nil || limit < 1 || limit > MaxPageSize {
			return PageRequest{}, Validation(Details{"limit": {"Must be a whole number from 1 to " + strconv.Itoa(MaxPageSize) + "."}})
		}
		request.Limit = limit
	}
	if len(request.Cursor) > 1024 {
		return PageRequest{}, Validation(Details{"cursor": {invalidCursor}})
	}
	return request, nil
}

// EncodeCursor is base64url JSON of value.
func EncodeCursor(value any) string {
	encoded, err := json.Marshal(value)
	if err != nil {
		panic(err) // cursors are plain structs
	}
	return base64.RawURLEncoding.EncodeToString(encoded)
}

// DecodeCursor fills dst from a cursor EncodeCursor wrote; anything else is 422.
func DecodeCursor(cursor string, dst any) error {
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil || json.Unmarshal(raw, dst) != nil {
		return Validation(Details{"cursor": {invalidCursor}})
	}
	return nil
}

// NewPage builds a page from rows fetched with LIMIT limit+1: the extra row only
// says whether another page exists, and the last returned row becomes the cursor.
func NewPage[T any](rows []T, limit int, cursorOf func(T) any) Page[T] {
	page := Page[T]{Items: rows}
	if page.Items == nil {
		page.Items = []T{}
	}
	if len(rows) > limit {
		page.Items = rows[:limit]
		next := EncodeCursor(cursorOf(rows[limit-1]))
		page.NextCursor = &next
	}
	return page
}
