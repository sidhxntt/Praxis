// Package storage is the S3 adapter (object-storage): AWS S3, or any S3-compatible
// store (the local Versity Gateway) with path-style addressing and SigV4 presigning.
package storage

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	v4 "github.com/aws/aws-sdk-go-v2/aws/signer/v4"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"

	"example.com/{{projectName}}/internal/config"
)

// Storage owns the S3 client and the bucket.
type Storage struct {
	client  *s3.Client
	presign *s3.PresignClient
	cfg     config.Storage
}

// New builds the client from the typed config; it does no network I/O.
func New(ctx context.Context, cfg config.Storage) (*Storage, error) {
	options := []func(*awsconfig.LoadOptions) error{awsconfig.WithRegion(cfg.Region)}
	if cfg.AccessKey != "" || cfg.SecretKey != "" {
		options = append(options, awsconfig.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(cfg.AccessKey, cfg.SecretKey, "")))
	}
	loaded, err := awsconfig.LoadDefaultConfig(ctx, options...)
	if err != nil {
		return nil, fmt.Errorf("load the S3 configuration: %w", err)
	}
	client := s3.NewFromConfig(loaded, func(options *s3.Options) {
		if cfg.Endpoint != "" {
			options.BaseEndpoint = aws.String(cfg.Endpoint)
			options.UsePathStyle = true
		}
		if strings.HasPrefix(cfg.Endpoint, googleEndpoint) {
			options.HTTPSignerV4 = googleSigner{options.HTTPSignerV4}
		}
	})
	return &Storage{client: client, presign: s3.NewPresignClient(client), cfg: cfg}, nil
}

// googleEndpoint is Cloud Storage's S3-compatible API.
const googleEndpoint = "https://storage.googleapis.com"

// googleSigner leaves Accept-Encoding out of the signature. The SDK signs it, and Google changes it
// on the way in, so every signed request would be refused (aws-sdk-go-v2 issue 1816).
type googleSigner struct{ s3.HTTPSignerV4 }

// SignHTTP implements s3.HTTPSignerV4.
func (s googleSigner) SignHTTP(ctx context.Context, credentials aws.Credentials, request *http.Request, payloadHash, service, region string,
	signingTime time.Time, options ...func(*v4.SignerOptions)) error {
	request.Header.Del("Accept-Encoding")
	return s.HTTPSignerV4.SignHTTP(ctx, credentials, request, payloadHash, service, region, signingTime, options...)
}

// Client is the S3 client; Bucket the configured bucket.
func (s *Storage) Client() *s3.Client { return s.client }

// Bucket is S3_BUCKET.
func (s *Storage) Bucket() string { return s.cfg.Bucket }

// Name implements lifecycle.Component.
func (s *Storage) Name() string { return "object-storage" }

// Start checks that the bucket exists and the credentials reach it.
func (s *Storage) Start(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, s.cfg.RequestTimeout)
	defer cancel()
	if _, err := s.client.HeadBucket(ctx, &s3.HeadBucketInput{Bucket: aws.String(s.cfg.Bucket)}); err != nil {
		return fmt.Errorf("check bucket %q: %w", s.cfg.Bucket, err)
	}
	return nil
}

// Stop has nothing to release.
func (s *Storage) Stop(context.Context) error { return nil }

// PresignGet returns a time-limited download URL for key (S3_PRESIGN_TTL_SECONDS).
func (s *Storage) PresignGet(ctx context.Context, key string) (string, time.Time, error) {
	request, err := s.presign.PresignGetObject(ctx, &s3.GetObjectInput{Bucket: aws.String(s.cfg.Bucket), Key: aws.String(key)},
		s3.WithPresignExpires(s.cfg.PresignTTL))
	if err != nil {
		return "", time.Time{}, err
	}
	return request.URL, time.Now().Add(s.cfg.PresignTTL), nil
}
