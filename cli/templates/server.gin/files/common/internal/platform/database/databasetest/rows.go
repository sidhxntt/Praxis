// Package databasetest helps integration tests (go test -tags integration) set up rows:
// InsertRow creates a row in any table, filling every required column, and the rows its
// foreign keys need first. Only tests import it.
package databasetest

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type column struct {
	name, dataType  string
	references      string
	referenceColumn string
}

// InsertRow inserts a row into table (its required columns filled with sample values,
// referenced rows created first) and returns its id as text, with a cleanup that deletes
// what it created, newest first.
func InsertRow(ctx context.Context, pool *pgxpool.Pool, table string) (string, func(), error) {
	var created []func()
	cleanup := func() {
		for index := len(created) - 1; index >= 0; index-- {
			created[index]()
		}
	}
	id, err := insert(ctx, pool, table, 0, &created)
	if err != nil {
		cleanup()
		return "", func() {}, err
	}
	return id, cleanup, nil
}

func insert(ctx context.Context, pool *pgxpool.Pool, table string, depth int, created *[]func()) (string, error) {
	if depth > 5 {
		return "", fmt.Errorf("the foreign keys from %s go more than five tables deep", table)
	}
	columns, err := requiredColumns(ctx, pool, table)
	if err != nil {
		return "", err
	}
	names := make([]string, 0, len(columns))
	values := make([]any, 0, len(columns))
	placeholders := make([]string, 0, len(columns))
	for index, item := range columns {
		var value any
		switch {
		case item.references == table:
			return "", fmt.Errorf("%s.%s references its own table and is required, so no first row can exist", table, item.name)
		case item.references != "":
			id, err := insert(ctx, pool, item.references, depth+1, created)
			if err != nil {
				return "", err
			}
			value = id
		default:
			value = sample(item.dataType, index)
		}
		names = append(names, pgx.Identifier{item.name}.Sanitize())
		values = append(values, value)
		placeholders = append(placeholders, fmt.Sprintf("$%d::%s", index+1, cast(item.dataType)))
	}
	query := fmt.Sprintf("INSERT INTO %s DEFAULT VALUES RETURNING id::text", pgx.Identifier{table}.Sanitize())
	if len(names) > 0 {
		query = fmt.Sprintf("INSERT INTO %s (%s) VALUES (%s) RETURNING id::text", pgx.Identifier{table}.Sanitize(), strings.Join(names, ", "), strings.Join(placeholders, ", "))
	}
	var id string
	if err := pool.QueryRow(ctx, query, values...).Scan(&id); err != nil {
		return "", fmt.Errorf("insert a %s row: %w", table, err)
	}
	*created = append(*created, func() {
		_, _ = pool.Exec(context.WithoutCancel(ctx), fmt.Sprintf("DELETE FROM %s WHERE id::text = $1", pgx.Identifier{table}.Sanitize()), id)
	})
	return id, nil
}

// requiredColumns are the NOT NULL columns without a default, with the table each foreign key references.
func requiredColumns(ctx context.Context, pool *pgxpool.Pool, table string) ([]column, error) {
	rows, err := pool.Query(ctx, `
		SELECT c.column_name, c.data_type, coalesce(ref.table_name, ''), coalesce(ref.column_name, '')
		FROM information_schema.columns c
		LEFT JOIN information_schema.key_column_usage k
			ON k.table_schema = c.table_schema AND k.table_name = c.table_name AND k.column_name = c.column_name
			AND k.constraint_name IN (SELECT constraint_name FROM information_schema.table_constraints
				WHERE constraint_type = 'FOREIGN KEY' AND table_schema = c.table_schema AND table_name = c.table_name)
		LEFT JOIN information_schema.constraint_column_usage ref
			ON ref.constraint_name = k.constraint_name AND ref.constraint_schema = k.constraint_schema
		WHERE c.table_schema = current_schema() AND c.table_name = $1
			AND c.is_nullable = 'NO' AND c.column_default IS NULL
		ORDER BY c.ordinal_position`, table)
	if err != nil {
		return nil, err
	}
	columns, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (column, error) {
		var item column
		err := row.Scan(&item.name, &item.dataType, &item.references, &item.referenceColumn)
		return item, err
	})
	if err == nil && len(columns) == 0 {
		var exists bool
		if err := pool.QueryRow(ctx, "SELECT to_regclass($1) IS NOT NULL", table).Scan(&exists); err != nil || !exists {
			return nil, fmt.Errorf("there is no table %s (are the migrations applied?)", table)
		}
	}
	return columns, err
}

func sample(dataType string, index int) any {
	switch dataType {
	case "integer", "smallint", "bigint", "numeric", "double precision", "real":
		return "1"
	case "boolean":
		return "false"
	case "uuid":
		suffix := randomSuffix()
		return "00000000-0000-4000-8000-" + suffix
	case "timestamp with time zone", "timestamp without time zone", "date":
		return "2026-01-01T00:00:00Z"
	case "jsonb", "json":
		return "{}"
	}
	return fmt.Sprintf("fixture-%d-%s", index, randomSuffix())
}

func cast(dataType string) string {
	switch dataType {
	case "character varying", "character":
		return "text"
	case "USER-DEFINED", "ARRAY":
		return "text"
	}
	return dataType
}

// randomSuffix is 12 hex characters, so sample values never collide on a unique column.
func randomSuffix() string {
	random := make([]byte, 6)
	_, _ = rand.Read(random)
	return hex.EncodeToString(random)
}
