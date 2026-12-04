package httpapi

import (
	"errors"
	"reflect"
	"strings"

	"github.com/alexedwards/scs/v2"
	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
	"github.com/nimap-dev/nimap/internal/media"
	"github.com/nimap-dev/nimap/internal/text"
)

// NewAPI creates the huma API on router and registers every operation.
//
// pool, sessions and oidc may be nil when the API is built only to emit the OpenAPI
// document (see the `openapi` command): handlers are registered but never
// invoked during specification generation.
func NewAPI(router chi.Router, version string, pool *pgxpool.Pool, sessions *scs.SessionManager, store *media.Store, oidc *auth.OIDCProvider) huma.API {
	huma.DefaultArrayNullable = false

	q := gen.New(pool)

	config := huma.DefaultConfig("nimap API", version)
	config.Components.SecuritySchemes = map[string]*huma.SecurityScheme{
		"session": {
			Type:        "apiKey",
			In:          "cookie",
			Name:        auth.SessionCookieName,
			Description: "The session cookie set by logging in through the web interface or POST /api/auth/login.",
		},
		"apiKey": {
			Type:        "http",
			Scheme:      "bearer",
			Description: "An API key from the account page, sent as Authorization: Bearer <key>. It acts as its user, except for the operations that need a session.",
		},
	}

	api := humachi.New(router, config)
	api.UseMiddleware(NewAuthMiddleware(api, sessions, q))
	RegisterAuth(api, q, sessions)
	RegisterAuthProviders(api, oidc)
	RegisterAPIKeys(api, q)
	RegisterBuildings(api, q)
	RegisterLocations(api, q)
	RegisterAdmin(api, q)
	RegisterAssets(api, q, pool, store)
	RegisterDeviceTypes(api, q)
	RegisterDeviceModels(api, q, pool)
	RegisterDevices(api, q, pool)
	RegisterDevicePlacements(api, q, pool)
	RegisterManufacturers(api, q, pool)
	RegisterTags(api, q)
	RegisterFloors(api, q)
	RegisterRooms(api, q)
	RegisterRoomTypes(api, q)
	RegisterFloorPlans(api, q, pool, store)

	// The middleware decides access from each operation's metadata; the
	// document says the same, so a client sees which operations take a key.
	for _, item := range api.OpenAPI().Paths {
		for _, op := range []*huma.Operation{
			item.Get, item.Post, item.Put, item.Patch, item.Delete,
		} {
			if op == nil {
				continue
			}

			_, needsPermission := requiresPermission(op)
			switch {
			case requiresSession(op):
				op.Security = []map[string][]string{{"session": {}}}
			case needsPermission || requiresAuth(op):
				op.Security = []map[string][]string{{"session": {}}, {"apiKey": {}}}
			}
		}
	}

	return api
}

// isStillReferenced reports whether a delete failed because other rows still
// point at the record.
func isStillReferenced(err error) bool {
	var pgErr *pgconn.PgError

	return errors.As(err, &pgErr) && (pgErr.Code == "23001" || pgErr.Code == "23503")
}

// trimText trims the text fields of a request body before its handler sees
// them. A blank optional field becomes a missing one, and a blank required one
// (a string with a minLength, which spaces alone satisfy) is refused.
func trimText(body any) []error {
	value := reflect.ValueOf(body).Elem()

	var errs []error
	for i := range value.NumField() {
		field := value.Type().Field(i)
		switch {
		case field.Type.Kind() == reflect.String:
			trimmed := strings.TrimSpace(value.Field(i).String())
			value.Field(i).SetString(trimmed)
			if trimmed == "" && field.Tag.Get("minLength") != "" {
				name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
				errs = append(errs, &huma.ErrorDetail{
					Location: "body." + name,
					Message:  "cannot be blank",
					Value:    "",
				})
			}
		case field.Type == reflect.TypeFor[*string]():
			trimmed := text.TrimmedOrNil(value.Field(i).Interface().(*string))
			value.Field(i).Set(reflect.ValueOf(trimmed))
		}
	}

	return errs
}
