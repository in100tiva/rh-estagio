package migrations

import "go.laravel.com/db"

// All lista todas as migrations da aplicação em ordem de execução.
var All = []db.Migration{
	{Name: "2026_12_03_000001_create_rh_tables", Run: createRHTables},
	{Name: "2026_12_03_000002_seed_defaults", Run: seedDefaults},
}
