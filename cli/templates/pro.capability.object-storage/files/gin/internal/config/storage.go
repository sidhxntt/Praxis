package config

import (
	"net/url"
	"time"
)

// Storage is the S3-compatible object store (object-storage).
type Storage struct {
	// Endpoint is set for a non-AWS store (path-style addressing); empty uses AWS.
	Endpoint       string
	Region         string
	Bucket         string
	AccessKey      string
	SecretKey      string
	PresignTTL     time.Duration
	RequestTimeout time.Duration
}

func (r *reader) storage(production bool) Storage {
	fallback := "http://localhost:7070"
	if production {
		fallback = ""
	}
	storage := Storage{
		Endpoint:       r.String("S3_ENDPOINT", fallback),
		Region:         r.String("S3_REGION", "us-east-1"),
		Bucket:         r.String("S3_BUCKET", "praxis"),
		AccessKey:      r.String("S3_ACCESS_KEY", ""),
		SecretKey:      r.String("S3_SECRET_KEY", ""),
		PresignTTL:     time.Duration(r.integer("S3_PRESIGN_TTL_SECONDS", 900, 1, 604_800)) * time.Second,
		RequestTimeout: r.milliseconds("S3_REQUEST_TIMEOUT_MS", 10_000, 1),
	}
	if storage.Endpoint != "" {
		if parsed, err := url.Parse(storage.Endpoint); err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			r.fail("S3_ENDPOINT", "must be an http(s) URL such as http://localhost:7070")
		}
	}
	if production && (storage.AccessKey == "") != (storage.SecretKey == "") {
		r.fail("S3_ACCESS_KEY", "and S3_SECRET_KEY must be set together in production (or neither, to use the cloud's own credentials)")
	}
	return storage
}
