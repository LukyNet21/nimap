package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
	"github.com/nimap-dev/nimap/internal/httpapi/apitypes"
	"github.com/nimap-dev/nimap/internal/text"
	"github.com/nimap-dev/nimap/internal/utils"
)

type BuildingRef struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type FloorResponse struct {
	ID        uuid.UUID                `json:"id"`
	Building  BuildingRef              `json:"building"`
	Name      string                   `json:"name"`
	Number    int16                    `json:"number" doc:"Order of the floor in its building; 0 is usually the ground floor and basements are negative"`
	Elevation *float64                 `json:"elevation,omitempty" doc:"Height of the floor level in metres"`
	RoomCount int64                    `json:"roomCount" doc:"Rooms on the floor, whatever their status"`
	Status    apitypes.LifecycleStatus `json:"status"`
	CreatedAt time.Time                `json:"createdAt"`
	UpdatedAt time.Time                `json:"updatedAt"`
}

type GetFloorInput struct {
	ID uuid.UUID `path:"id"`
}

type ListFloorsInput struct {
	Status     []apitypes.LifecycleStatus `query:"status" doc:"Lifecycle statuses to include. Defaults to planned and active."`
	BuildingID uuid.UUID                  `query:"buildingId" doc:"Only return the floors of this building."`
}

type CreateFloorRequest struct {
	BuildingID uuid.UUID                `json:"buildingId" doc:"The building the floor belongs to; it cannot be changed later"`
	Name       string                   `json:"name" minLength:"1" maxLength:"200"`
	Number     int16                    `json:"number" doc:"Unique within the building; 0 is usually the ground floor and basements are negative"`
	Elevation  *float64                 `json:"elevation,omitempty" doc:"Height of the floor level in metres"`
	Status     apitypes.LifecycleStatus `json:"status"`
}

func (r *CreateFloorRequest) Resolve(huma.Context) []error {
	return trimText(r)
}

type CreateFloorInput struct {
	Body CreateFloorRequest
}

type UpdateFloorRequest struct {
	Name      string   `json:"name" minLength:"1" maxLength:"200"`
	Number    int16    `json:"number" doc:"Unique within the building; 0 is usually the ground floor and basements are negative"`
	Elevation *float64 `json:"elevation,omitempty" doc:"Height of the floor level in metres"`
}

func (r *UpdateFloorRequest) Resolve(huma.Context) []error {
	return trimText(r)
}

type UpdateFloorInput struct {
	ID   uuid.UUID `path:"id"`
	Body UpdateFloorRequest
}

type UpdateFloorStatusRequest struct {
	Status apitypes.LifecycleStatus `json:"status"`
}

type UpdateFloorStatusInput struct {
	ID   uuid.UUID `path:"id"`
	Body UpdateFloorStatusRequest
}

type DeleteFloorInput struct {
	ID uuid.UUID `path:"id"`
}

type FloorOutput struct {
	Body FloorResponse
}

type ListFloorsOutput struct {
	Body []FloorResponse
}

func RegisterFloors(api huma.API, q *gen.Queries) {
	huma.Register(api, huma.Operation{
		OperationID: "get-floor",
		Method:      http.MethodGet,
		Path:        "/api/floors/{id}",
		Summary:     "Returns the floor with the provided id",
		Tags:        []string{"floors"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *GetFloorInput) (*FloorOutput, error) {
		body, err := getFloorResponse(ctx, q, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor not found")
			}

			return nil, huma.Error500InternalServerError("floor get failed")
		}

		return &FloorOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-floors",
		Method:      http.MethodGet,
		Path:        "/api/floors",
		Summary:     "Returns all floors, optionally narrowed to a single building",
		Tags:        []string{"floors"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *ListFloorsInput) (*ListFloorsOutput, error) {
		rows, err := q.ListFloors(ctx, gen.ListFloorsParams{
			Statuses:   apitypes.LifecycleStatusStrings(in.Status),
			BuildingID: utils.UUIDFilter(in.BuildingID),
		})
		if err != nil {
			return nil, huma.Error500InternalServerError("floor list failed")
		}

		result := make([]FloorResponse, 0, len(rows))
		for _, row := range rows {
			result = append(result, floorResponse(gen.GetFloorRow(row)))
		}

		return &ListFloorsOutput{Body: result}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-floor",
		Method:        http.MethodPost,
		Path:          "/api/floors",
		Summary:       "Creates a floor in a building",
		Tags:          []string{"floors"},
		DefaultStatus: http.StatusCreated,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *CreateFloorInput) (*FloorOutput, error) {
		id, err := q.CreateFloor(ctx, gen.CreateFloorParams{
			BuildingID: in.Body.BuildingID,
			Name:       in.Body.Name,
			Number:     in.Body.Number,
			Elevation:  in.Body.Elevation,
			Status:     gen.LifecycleStatus(in.Body.Status),
		})
		if err != nil {
			if invalid := floorCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("floor creation failed")
		}

		body, err := getFloorResponse(ctx, q, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor creation failed")
		}

		return &FloorOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-floor",
		Method:      http.MethodPut,
		Path:        "/api/floors/{id}",
		Summary:     "Updates the floor with the provided id",
		Tags:        []string{"floors"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *UpdateFloorInput) (*FloorOutput, error) {
		id, err := q.UpdateFloor(ctx, gen.UpdateFloorParams{
			ID:        in.ID,
			Name:      in.Body.Name,
			Number:    in.Body.Number,
			Elevation: in.Body.Elevation,
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor not found")
			}

			if invalid := floorCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("floor update failed")
		}

		body, err := getFloorResponse(ctx, q, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor update failed")
		}

		return &FloorOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-floor-status",
		Method:      http.MethodPatch,
		Path:        "/api/floors/{id}/status",
		Summary:     "Updates the status of the floor with the provided id",
		Tags:        []string{"floors"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *UpdateFloorStatusInput) (*FloorOutput, error) {
		id, err := q.UpdateFloorStatus(ctx, gen.UpdateFloorStatusParams{
			ID:     in.ID,
			Status: gen.LifecycleStatus(in.Body.Status),
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor not found")
			}

			return nil, huma.Error500InternalServerError("floor status update failed")
		}

		body, err := getFloorResponse(ctx, q, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor status update failed")
		}

		return &FloorOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-floor",
		Method:        http.MethodDelete,
		Path:          "/api/floors/{id}",
		Summary:       "Deletes the floor with the provided id",
		Description:   "Refused while the floor has any room, floor plan version or placed device.",
		Tags:          []string{"floors"},
		DefaultStatus: http.StatusNoContent,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *DeleteFloorInput) (*struct{}, error) {
		devices, err := q.CountCurrentPlacementsOnFloor(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor deletion failed")
		}
		if devices > 0 {
			return nil, huma.Error409Conflict(fmt.Sprintf(
				"floor still has %s; move them or remove them from the map first",
				text.Plural(devices, "device", "devices"),
			))
		}

		affected, err := q.DeleteFloor(ctx, in.ID)
		if err != nil {
			if !isStillReferenced(err) {
				return nil, huma.Error500InternalServerError("floor deletion failed")
			}

			rooms, err := q.CountRoomsOnFloor(ctx, in.ID)
			if err != nil {
				return nil, huma.Error500InternalServerError("floor deletion failed")
			}
			plans, err := q.CountFloorPlanVersionsOnFloor(ctx, in.ID)
			if err != nil {
				return nil, huma.Error500InternalServerError("floor deletion failed")
			}

			var holding []string
			if rooms > 0 {
				holding = append(holding, text.Plural(rooms, "room", "rooms"))
			}
			if plans > 0 {
				holding = append(holding, text.Plural(plans, "floor plan version", "floor plan versions"))
			}

			return nil, huma.Error409Conflict(fmt.Sprintf(
				"floor still has %s; decommission it instead of deleting it",
				strings.Join(holding, " and "),
			))
		}

		if affected == 0 {
			return nil, huma.Error404NotFound("floor not found")
		}

		return nil, nil
	})
}

// floorCheckError turns a constraint on `floors` that the caller violated into
// a readable 4xx, and returns nil for anything else.
func floorCheckError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23503":
		return huma.Error422UnprocessableEntity("building not found")
	case "23505":
		return huma.Error409Conflict(
			"the building already has a floor with this number",
			&huma.ErrorDetail{Location: "body.number", Message: "number is taken"},
		)
	case "23514":
		return huma.Error422UnprocessableEntity("name cannot be blank")
	default:
		return nil
	}
}

// getFloorResponse reads a floor together with its building. The writes only
// return the id, so they come through here too and answer in the same shape.
func getFloorResponse(ctx context.Context, q *gen.Queries, id uuid.UUID) (FloorResponse, error) {
	row, err := q.GetFloor(ctx, id)
	if err != nil {
		return FloorResponse{}, err
	}

	return floorResponse(row), nil
}

func floorResponse(row gen.GetFloorRow) FloorResponse {
	f := row.Floor

	return FloorResponse{
		ID:        f.ID,
		Building:  BuildingRef{ID: f.BuildingID, Name: row.BuildingName},
		Name:      f.Name,
		Number:    f.Number,
		Elevation: f.Elevation,
		RoomCount: row.RoomCount,
		Status:    apitypes.LifecycleStatus(f.Status),
		CreatedAt: f.CreatedAt,
		UpdatedAt: f.UpdatedAt,
	}
}
