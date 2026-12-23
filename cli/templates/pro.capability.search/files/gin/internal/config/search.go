package config

import (
	"net/url"
	"time"
)

// Search is Elasticsearch (search).
type Search struct {
	URL            string
	APIKey         string
	RequestTimeout time.Duration
}

func (r *reader) search(production bool) Search {
	fallback := "http://localhost:9200"
	if production {
		fallback = ""
	}
	search := Search{
		URL:            r.String("ELASTICSEARCH_URL", fallback),
		APIKey:         r.String("ELASTICSEARCH_API_KEY", ""),
		RequestTimeout: r.milliseconds("ELASTICSEARCH_REQUEST_TIMEOUT_MS", 5_000, 1),
	}
	parsed, err := url.Parse(search.URL)
	switch {
	case search.URL == "":
		r.fail("ELASTICSEARCH_URL", "is required in production")
	case err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "":
		r.fail("ELASTICSEARCH_URL", "must be an http(s) URL such as http://localhost:9200")
	case production && search.APIKey != "" && parsed.Scheme != "https":
		r.fail("ELASTICSEARCH_URL", "must use https in production when ELASTICSEARCH_API_KEY is set")
	}
	return search
}
