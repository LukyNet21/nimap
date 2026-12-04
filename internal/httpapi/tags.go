package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
	"github.com/nimap-dev/nimap/internal/httpapi/apitypes"
)

type TagRef struct {
	ID    uuid.UUID         `json:"id"`
	Name  string            `json:"name"`
	Color apitypes.TagColor `json:"color"`
}

type TagResponse struct {
	ID         uuid.UUID         `json:"id"`
	Kind       apitypes.TagKind  `json:"kind" doc:"Which records the tag is for; each kind has a list of its own"`
	Name       string            `json:"name"`
	Color      apitypes.TagColor `json:"color"`
	UsageCount int64             `json:"usageCount" doc:"How many records carry the tag"`
	CreatedAt  time.Time         `json:"createdAt"`
	UpdatedAt  time.Time         `json:"updatedAt"`
}

type ListTagsInput struct {
	Kind apitypes.TagKind `query:"kind" required:"true"`
}

type CreateTagRequest struct {
	Kind  apitypes.TagKind   `json:"kind"`
	Name  string             `json:"name" minLength:"1"`
	Color *apitypes.TagColor `json:"color,omitempty" doc:"Leave it out to get the next colour of the palette"`
}

type CreateTagInput struct {
	Body CreateTagRequest
}

type UpdateTagRequest struct {
	Name  string            `json:"name" minLength:"1"`
	Color apitypes.TagColor `json:"color"`
}

type UpdateTagInput struct {
	ID   uuid.UUID `path:"id"`
	Body UpdateTagRequest
}

type DeleteTagInput struct {
	ID uuid.UUID `path:"id"`
}

type TagOutput struct {
	Body TagResponse
}

type ListTagsOutput struct {
	Body []TagResponse
}

func RegisterTags(api huma.API, q *gen.Queries) {
	huma.Register(api, huma.Operation{
		OperationID: "list-tags",
		Method:      http.MethodGet,
		Path:        "/api/tags",
		Summary:     "Returns the tags of one kind of record",
		Tags:        []string{"tags"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *ListTagsInput) (*ListTagsOutput, error) {
		rows, err := q.ListTags(ctx, gen.TagKind(in.Kind))
		if err != nil {
			return nil, huma.Error500InternalServerError("tag list failed")
		}

		result := make([]TagResponse, 0, len(rows))
		for _, row := range rows {
			result = append(result, TagResponse{
				ID:         row.ID,
				Kind:       apitypes.TagKind(row.Kind),
				Name:       row.Name,
				Color:      apitypes.TagColor(row.Color),
				UsageCount: row.UsageCount,
				CreatedAt:  row.CreatedAt,
				UpdatedAt:  row.UpdatedAt,
			})
		}

		return &ListTagsOutput{Body: result}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-tag",
		Method:        http.MethodPost,
		Path:          "/api/tags",
		Summary:       "Creates a tag",
		Description:   "A name already taken within the kind, in any case, is refused with 409 and the existing tag's id.",
		Tags:          []string{"tags"},
		DefaultStatus: http.StatusCreated,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *CreateTagInput) (*TagOutput, error) {
		name := strings.TrimSpace(in.Body.Name)
		kind := gen.TagKind(in.Body.Kind)

		var color gen.NullTagColor
		if in.Body.Color != nil {
			color = gen.NullTagColor{TagColor: gen.TagColor(*in.Body.Color), Valid: true}
		}

		tag, err := q.CreateTag(ctx, gen.CreateTagParams{
			Kind:  kind,
			Name:  name,
			Color: color,
		})
		if err != nil {
			if existing := tagNameTaken(ctx, q, err, kind, name); existing != nil {
				return nil, existing
			}

			if invalid := tagCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("tag creation failed")
		}

		return &TagOutput{Body: tagResponse(tag, 0)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-tag",
		Method:      http.MethodPut,
		Path:        "/api/tags/{id}",
		Summary:     "Renames or recolours the tag with the provided id",
		Description: "The kind of a tag never changes.",
		Tags:        []string{"tags"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *UpdateTagInput) (*TagOutput, error) {
		name := strings.TrimSpace(in.Body.Name)

		tag, err := q.UpdateTag(ctx, gen.UpdateTagParams{
			ID:    in.ID,
			Name:  name,
			Color: gen.TagColor(in.Body.Color),
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("tag not found")
			}

			if invalid := tagCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("tag update failed")
		}

		usage, err := q.CountTagUsage(ctx, tag.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("tag update failed")
		}

		return &TagOutput{Body: tagResponse(tag, usage)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-tag",
		Method:        http.MethodDelete,
		Path:          "/api/tags/{id}",
		Summary:       "Deletes the tag with the provided id",
		Description:   "The tag is taken off every record that carries it; the records stay.",
		Tags:          []string{"tags"},
		DefaultStatus: http.StatusNoContent,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *DeleteTagInput) (*struct{}, error) {
		affected, err := q.DeleteTag(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("tag deletion failed")
		}

		if affected == 0 {
			return nil, huma.Error404NotFound("tag not found")
		}

		return nil, nil
	})
}

func tagResponse(tag gen.Tag, usage int64) TagResponse {
	return TagResponse{
		ID:         tag.ID,
		Kind:       apitypes.TagKind(tag.Kind),
		Name:       tag.Name,
		Color:      apitypes.TagColor(tag.Color),
		UsageCount: usage,
		CreatedAt:  tag.CreatedAt,
		UpdatedAt:  tag.UpdatedAt,
	}
}

// tagNameTaken answers a unique violation on create with the tag that already
// has the name, so a form creating tags inline can use that one instead.
func tagNameTaken(
	ctx context.Context,
	q *gen.Queries,
	err error,
	kind gen.TagKind,
	name string,
) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23505" {
		return nil
	}

	id, findErr := q.FindTagByName(ctx, gen.FindTagByNameParams{Kind: kind, Name: name})
	if findErr != nil {
		return huma.Error409Conflict("a tag with that name already exists")
	}

	return huma.Error409Conflict(
		"a tag with that name already exists",
		&huma.ErrorDetail{Location: "body.name", Message: "taken by an existing tag", Value: id.String()},
	)
}

func tagCheckError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23505":
		return huma.Error409Conflict("a tag with that name already exists")
	case "23514":
		return huma.Error422UnprocessableEntity("name cannot be blank")
	default:
		return nil
	}
}

// tagGoneError answers a tag deleted between tagIDsParam and setTags the way
// tagIDsParam would have, and returns nil for anything else.
func tagGoneError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23503" {
		return nil
	}

	switch pgErr.ConstraintName {
	case "device_tag_tag_fk", "device_model_tag_tag_fk", "manufacturer_tag_tag_fk":
		return huma.Error422UnprocessableEntity(
			"tagIds has a tag that does not exist",
			&huma.ErrorDetail{Location: "body.tagIds", Message: "unknown tag, or one for another kind of record"},
		)
	default:
		return nil
	}
}

// tagIDsParam checks the tags a write wants on its record: every one has to
// exist and be of the record's kind. Nil means the request left tags out and
// the record keeps the ones it has.
func tagIDsParam(
	ctx context.Context,
	q *gen.Queries,
	kind gen.TagKind,
	ids *[]uuid.UUID,
) ([]uuid.UUID, error) {
	if ids == nil {
		return nil, nil
	}

	unique := slices.Clone(*ids)
	slices.SortFunc(unique, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	unique = slices.Compact(unique)
	if len(unique) == 0 {
		return unique, nil
	}

	found, err := q.CountTagsOfKind(ctx, gen.CountTagsOfKindParams{Kind: kind, Ids: unique})
	if err != nil {
		return nil, huma.Error500InternalServerError("tag check failed")
	}

	if found != int64(len(unique)) {
		return nil, huma.Error422UnprocessableEntity(
			fmt.Sprintf("tagIds has a tag that does not exist or is not a %s tag", strings.ReplaceAll(string(kind), "_", " ")),
			&huma.ErrorDetail{Location: "body.tagIds", Message: "unknown tag, or one for another kind of record"},
		)
	}

	return unique, nil
}

// setTags replaces the record's tags with ids. Nil ids leave them as they are.
func setTags(
	ctx context.Context,
	q *gen.Queries,
	kind gen.TagKind,
	owner uuid.UUID,
	ids []uuid.UUID,
) error {
	if ids == nil {
		return nil
	}

	switch kind {
	case gen.TagKindDevice:
		if err := q.DeleteDeviceTags(ctx, owner); err != nil {
			return err
		}
		return q.InsertDeviceTags(ctx, gen.InsertDeviceTagsParams{OwnerID: owner, TagIds: ids})
	case gen.TagKindDeviceModel:
		if err := q.DeleteDeviceModelTags(ctx, owner); err != nil {
			return err
		}
		return q.InsertDeviceModelTags(ctx, gen.InsertDeviceModelTagsParams{OwnerID: owner, TagIds: ids})
	default:
		if err := q.DeleteManufacturerTags(ctx, owner); err != nil {
			return err
		}
		return q.InsertManufacturerTags(ctx, gen.InsertManufacturerTagsParams{OwnerID: owner, TagIds: ids})
	}
}

// tagsByOwner reads the tags of a page of records in one query. Every owner
// gets a list, empty when it has no tags.
func tagsByOwner(
	ctx context.Context,
	q *gen.Queries,
	kind gen.TagKind,
	owners []uuid.UUID,
) (map[uuid.UUID][]TagRef, error) {
	result := make(map[uuid.UUID][]TagRef, len(owners))
	for _, owner := range owners {
		result[owner] = []TagRef{}
	}

	add := func(owner, id uuid.UUID, name string, color gen.TagColor) {
		result[owner] = append(result[owner], TagRef{ID: id, Name: name, Color: apitypes.TagColor(color)})
	}

	switch kind {
	case gen.TagKindDevice:
		rows, err := q.ListDeviceTags(ctx, owners)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			add(row.OwnerID, row.ID, row.Name, row.Color)
		}
	case gen.TagKindDeviceModel:
		rows, err := q.ListDeviceModelTags(ctx, owners)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			add(row.OwnerID, row.ID, row.Name, row.Color)
		}
	default:
		rows, err := q.ListManufacturerTags(ctx, owners)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			add(row.OwnerID, row.ID, row.Name, row.Color)
		}
	}

	return result, nil
}
