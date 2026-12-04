package resources

import (
	"embed"
	"io/fs"
)

//go:embed all:views
var files embed.FS

var Views, _ = fs.Sub(files, "views")
