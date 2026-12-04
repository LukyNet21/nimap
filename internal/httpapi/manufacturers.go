package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
	"github.com/nimap-dev/nimap/internal/text"
)

type ManufacturerResponse struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Website   *string   `json:"website,omitempty"`
	Notes     *string   `json:"notes,omitempty"`
	Tags      []TagRef  `json:"tags" doc:"The manufacturer's tags, by name"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type ManufacturerRequest struct {
	Name    string       `json:"name" minLength:"1"`
	Website *string      `json:"website,omitempty"`
	Notes   *string      `json:"notes,omitempty"`
	TagIDs  *[]uuid.UUID `json:"tagIds,omitempty" doc:"Manufacturer tags, replacing the ones it has; leave it out to keep them"`
}

type ListManufacturersInput struct {
	TagID []uuid.UUID `query:"tagId" doc:"Only return manufacturers with at least one of these tags."`
}

type GetManufacturerInput struct {
	ID uuid.UUID `path:"id"`
}

type CreateManufacturerInput struct {
	Body ManufacturerRequest
}

type UpdateManufacturerInput struct {
	ID   uuid.UUID `path:"id"`
	Body ManufacturerRequest
}

type DeleteManufacturerInput struct {
	ID uuid.UUID `path:"id"`
}

type GetManufacturerOutput struct {
	Body ManufacturerResponse
}

type ListManufacturersOutput struct {
	Body []ManufacturerResponse
}

type CreateManufacturerOutput struct {
	Body ManufacturerResponse
}

type UpdateManufacturerOutput struct {
	Body ManufacturerResponse
}

func RegisterManufacturers(api huma.API, q *gen.Queries, pool *pgxpool.Pool) {
	huma.Register(api, huma.Operation{
		OperationID: "get-manufacturer",
		Method:      http.MethodGet,
		Path:        "/api/manufacturers/{id}",
		Summary:     "Returns the manufacturer with the provided id",
		Tags:        []string{"manufacturers"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(
		ctx context.Context,
		in *GetManufacturerInput,
	) (*GetManufacturerOutput, error) {
		manufacturer, err := q.GetManufacturer(ctx, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("manufacturer not found")
			}

			return nil, huma.Error500InternalServerError(
				"manufacturer get failed",
			)
		}

		body, err := withManufacturerTags(ctx, q, manufacturer)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer get failed",
			)
		}

		return &GetManufacturerOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-manufacturers",
		Method:      http.MethodGet,
		Path:        "/api/manufacturers",
		Summary:     "Returns all manufacturers",
		Tags:        []string{"manufacturers"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(
		ctx context.Context,
		in *ListManufacturersInput,
	) (*ListManufacturersOutput, error) {
		rows, err := q.ListManufacturers(ctx, in.TagID)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer list failed",
			)
		}

		ids := make([]uuid.UUID, len(rows))
		for i, row := range rows {
			ids[i] = row.ID
		}

		tags, err := tagsByOwner(ctx, q, gen.TagKindManufacturer, ids)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer list failed",
			)
		}

		result := make([]ManufacturerResponse, 0, len(rows))
		for _, row := range rows {
			manufacturer := manufacturerResponse(row)
			manufacturer.Tags = tags[row.ID]
			result = append(result, manufacturer)
		}

		return &ListManufacturersOutput{Body: result}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-manufacturer",
		Method:        http.MethodPost,
		Path:          "/api/manufacturers",
		Summary:       "Creates a manufacturer",
		Tags:          []string{"manufacturers"},
		DefaultStatus: http.StatusCreated,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(
		ctx context.Context,
		in *CreateManufacturerInput,
	) (*CreateManufacturerOutput, error) {
		tagIDs, err := tagIDsParam(ctx, q, gen.TagKindManufacturer, in.Body.TagIDs)
		if err != nil {
			return nil, err
		}

		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer creation failed",
			)
		}
		defer tx.Rollback(ctx)

		qtx := q.WithTx(tx)

		manufacturer, err := qtx.CreateManufacturer(ctx, gen.CreateManufacturerParams{
			Name:    in.Body.Name,
			Website: in.Body.Website,
			Notes:   in.Body.Notes,
		})
		if err != nil {
			if invalid := manufacturerCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError(
				"manufacturer creation failed",
			)
		}

		err = setTags(ctx, qtx, gen.TagKindManufacturer, manufacturer.ID, tagIDs)
		if err != nil {
			if gone := tagGoneError(err); gone != nil {
				return nil, gone
			}

			return nil, huma.Error500InternalServerError(
				"manufacturer creation failed",
			)
		}

		if err := tx.Commit(ctx); err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer creation failed",
			)
		}

		body, err := withManufacturerTags(ctx, q, manufacturer)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer creation failed",
			)
		}

		return &CreateManufacturerOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-manufacturer",
		Method:      http.MethodPut,
		Path:        "/api/manufacturers/{id}",
		Summary:     "Updates the manufacturer with the provided id",
		Tags:        []string{"manufacturers"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(
		ctx context.Context,
		in *UpdateManufacturerInput,
	) (*UpdateManufacturerOutput, error) {
		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer update failed",
			)
		}
		defer tx.Rollback(ctx)

		qtx := q.WithTx(tx)

		manufacturer, err := qtx.UpdateManufacturer(ctx, gen.UpdateManufacturerParams{
			ID:      in.ID,
			Name:    in.Body.Name,
			Website: in.Body.Website,
			Notes:   in.Body.Notes,
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("manufacturer not found")
			}

			if invalid := manufacturerCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError(
				"manufacturer update failed",
			)
		}

		tagIDs, err := tagIDsParam(ctx, qtx, gen.TagKindManufacturer, in.Body.TagIDs)
		if err != nil {
			return nil, err
		}

		err = setTags(ctx, qtx, gen.TagKindManufacturer, manufacturer.ID, tagIDs)
		if err != nil {
			if gone := tagGoneError(err); gone != nil {
				return nil, gone
			}

			return nil, huma.Error500InternalServerError(
				"manufacturer update failed",
			)
		}

		if err := tx.Commit(ctx); err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer update failed",
			)
		}

		body, err := withManufacturerTags(ctx, q, manufacturer)
		if err != nil {
			return nil, huma.Error500InternalServerError(
				"manufacturer update failed",
			)
		}

		return &UpdateManufacturerOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-manufacturer",
		Method:        http.MethodDelete,
		Path:          "/api/manufacturers/{id}",
		Summary:       "Deletes the manufacturer with the provided id",
		Description:   "Refused while any device model is made by the manufacturer.",
		Tags:          []string{"manufacturers"},
		DefaultStatus: http.StatusNoContent,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(
		ctx context.Context,
		in *DeleteManufacturerInput,
	) (*struct{}, error) {
		affected, err := q.DeleteManufacturer(ctx, in.ID)
		if err != nil {
			var pgErr *pgconn.PgError
			if !errors.As(err, &pgErr) ||
				(pgErr.Code != "23001" && pgErr.Code != "23503") {
				return nil, huma.Error500InternalServerError(
					"manufacturer deletion failed",
				)
			}

			models, err := q.CountDeviceModelsWithManufacturer(ctx, in.ID)
			if err != nil {
				return nil, huma.Error500InternalServerError(
					"manufacturer deletion failed",
				)
			}

			return nil, huma.Error409Conflict(fmt.Sprintf(
				"manufacturer still has %s and cannot be deleted",
				text.Plural(models, "device model", "device models"),
			))
		}

		if affected == 0 {
			return nil, huma.Error404NotFound("manufacturer not found")
		}

		return nil, nil
	})
}

// manufacturerCheckError turns a constraint on `manufacturers` that the caller
// violated into a readable 4xx, and returns nil for anything else.
func manufacturerCheckError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23505":
		return huma.Error409Conflict("a manufacturer with that name already exists")
	case "23514":
		switch pgErr.ConstraintName {
		case "manufacturer_name_not_blank":
			return huma.Error422UnprocessableEntity("name cannot be blank")
		case "manufacturer_website_not_blank":
			return huma.Error422UnprocessableEntity("website cannot be blank")
		default:
			return huma.Error422UnprocessableEntity("manufacturer is not valid")
		}
	default:
		return nil
	}
}

// withManufacturerTags answers for one manufacturer with its tags.
func withManufacturerTags(
	ctx context.Context,
	q *gen.Queries,
	manufacturer gen.Manufacturer,
) (ManufacturerResponse, error) {
	tags, err := tagsByOwner(ctx, q, gen.TagKindManufacturer, []uuid.UUID{manufacturer.ID})
	if err != nil {
		return ManufacturerResponse{}, err
	}

	body := manufacturerResponse(manufacturer)
	body.Tags = tags[manufacturer.ID]

	return body, nil
}

// manufacturerResponse is shared with the device models, which nest their
// manufacturer.
func manufacturerResponse(manufacturer gen.Manufacturer) ManufacturerResponse {
	return ManufacturerResponse{
		ID:        manufacturer.ID,
		Name:      manufacturer.Name,
		Website:   manufacturer.Website,
		Notes:     manufacturer.Notes,
		CreatedAt: manufacturer.CreatedAt,
		UpdatedAt: manufacturer.UpdatedAt,
	}
}
