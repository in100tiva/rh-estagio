package migrations

import (
	"context"

	"app/database/seeders"
)

// seedDefaults popula o admin inicial e os templates padrão de forma idempotente.
func seedDefaults(ctx context.Context) error {
	return seeders.SeedDefaults(ctx)
}
