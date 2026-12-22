package config

// Realtime is who may open a WebSocket (realtime). Origins are host patterns matched
// like path.Match against the Origin's host ("localhost:3000", "*.example.com"); the
// API's own host is always allowed. Empty means the API's own host only.
type Realtime struct {
	Origins []string
}

func (r *reader) realtime(production bool) Realtime {
	origins := r.List("WEBSOCKET_ORIGINS")
	for _, origin := range origins {
		if production && origin == "*" {
			r.fail("WEBSOCKET_ORIGINS", "must list explicit hosts in production; \"*\" is refused")
		}
	}
	return Realtime{Origins: origins}
}
