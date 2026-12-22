// Package db embeds the SQL migrations, so the binary cmd/migrate builds into
// carries exactly the migrations of its commit.
package db

import (
	"embed"
	"io/fs"
)

//go:embed migrations/*.sql
var files embed.FS

// Migrations is the migrations folder.
func Migrations() fs.FS {
	sub, err := fs.Sub(files, "migrations")
	if err != nil {
		panic(err) // the folder is embedded at build time
	}
	return sub
}
