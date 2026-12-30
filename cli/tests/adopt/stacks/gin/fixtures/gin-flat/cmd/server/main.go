// Command server lends the tools of the shed.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/acme/toolshed/internal/api"
	"github.com/acme/toolshed/internal/store"
)

func main() {
	admin := os.Getenv("ADMIN_NAME")
	if admin == "" {
		log.Fatal("ADMIN_NAME is required")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "9000"
	}
	pool, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           api.NewRouter(store.New(pool), admin),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	log.Println("listening on", port)
	log.Fatal(server.ListenAndServe())
}
