run:
	go run ./cmd/server
migrate:
	migrate -path migrations -database "$(DATABASE_URL)" up
test:
	go test ./...
