package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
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

type FloorRef struct {
	ID     uuid.UUID `json:"id"`
	Name   string    `json:"name"`
	Number int16     `json:"number"`
}

type RoomTypeRef struct {
	ID   uuid.UUID `json:"id"`
	Code string    `json:"code"`
	Name string    `json:"name"`
	Icon string    `json:"icon" doc:"A lucide icon name"`
}

type RoomResponse struct {
	ID          uuid.UUID                `json:"id"`
	Floor       FloorRef                 `json:"floor"`
	Building    BuildingRef              `json:"building"`
	RoomType    *RoomTypeRef             `json:"roomType,omitempty"`
	Name        string                   `json:"name"`
	Number      *string                  `json:"number,omitempty" doc:"The room number as it is written on the door"`
	Description *string                  `json:"description,omitempty"`
	Department  *string                  `json:"department,omitempty" doc:"Department or person responsible for the room"`
	Notes       *string                  `json:"notes,omitempty"`
	Outline     *apitypes.MultiPolygon   `json:"outline,omitempty" doc:"The shape of the room in [longitude, latitude]; omit for a room nobody has drawn yet"`
	Status      apitypes.LifecycleStatus `json:"status"`
	CreatedAt   time.Time                `json:"createdAt"`
	UpdatedAt   time.Time                `json:"updatedAt"`
}

type GetRoomInput struct {
	ID uuid.UUID `path:"id"`
}

type ListRoomsInput struct {
	Status     []apitypes.LifecycleStatus `query:"status" doc:"Lifecycle statuses to include. Defaults to planned and active."`
	FloorID    uuid.UUID                  `query:"floorId" doc:"Only return the rooms on this floor."`
	BuildingID uuid.UUID                  `query:"buildingId" doc:"Only return the rooms in this building, on any of its floors."`
	RoomTypeID uuid.UUID                  `query:"roomTypeId" doc:"Only return rooms of this type."`
}

type CreateRoomRequest struct {
	FloorID     uuid.UUID                `json:"floorId" doc:"The floor the room is on; it cannot be changed later"`
	RoomTypeID  *uuid.UUID               `json:"roomTypeId,omitempty"`
	Name        string                   `json:"name" minLength:"1"`
	Number      *string                  `json:"number,omitempty" doc:"The room number as it is written on the door"`
	Description *string                  `json:"description,omitempty"`
	Department  *string                  `json:"department,omitempty" doc:"Department or person responsible for the room"`
	Notes       *string                  `json:"notes,omitempty"`
	Outline     *apitypes.MultiPolygon   `json:"outline,omitempty" doc:"The shape of the room in [longitude, latitude]"`
	Status      apitypes.LifecycleStatus `json:"status"`
}

type CreateRoomInput struct {
	Body CreateRoomRequest
}

type UpdateRoomRequest struct {
	RoomTypeID  *uuid.UUID             `json:"roomTypeId,omitempty"`
	Name        string                 `json:"name" minLength:"1"`
	Number      *string                `json:"number,omitempty" doc:"The room number as it is written on the door"`
	Description *string                `json:"description,omitempty"`
	Department  *string                `json:"department,omitempty" doc:"Department or person responsible for the room"`
	Notes       *string                `json:"notes,omitempty"`
	Outline     *apitypes.MultiPolygon `json:"outline,omitempty" doc:"The shape of the room in [longitude, latitude]; omit to remove it"`
}

type UpdateRoomInput struct {
	ID   uuid.UUID `path:"id"`
	Body UpdateRoomRequest
}

type UpdateRoomStatusRequest struct {
	Status apitypes.LifecycleStatus `json:"status"`
}

type UpdateRoomStatusInput struct {
	ID   uuid.UUID `path:"id"`
	Body UpdateRoomStatusRequest
}

type DeleteRoomInput struct {
	ID uuid.UUID `path:"id"`
}

type RoomOutput struct {
	Body RoomResponse
}

type ListRoomsOutput struct {
	Body []RoomResponse
}

func RegisterRooms(api huma.API, q *gen.Queries) {
	huma.Register(api, huma.Operation{
		OperationID: "get-room",
		Method:      http.MethodGet,
		Path:        "/api/rooms/{id}",
		Summary:     "Returns the room with the provided id",
		Tags:        []string{"rooms"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *GetRoomInput) (*RoomOutput, error) {
		body, err := getRoomResponse(ctx, q, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("room not found")
			}

			return nil, huma.Error500InternalServerError("room get failed")
		}

		return &RoomOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-rooms",
		Method:      http.MethodGet,
		Path:        "/api/rooms",
		Summary:     "Returns all rooms, optionally narrowed to a floor, building or type",
		Tags:        []string{"rooms"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *ListRoomsInput) (*ListRoomsOutput, error) {
		statuses := in.Status
		if len(statuses) == 0 {
			statuses = apitypes.ActiveLifecycleStatuses
		}

		rows, err := q.ListRooms(ctx, gen.ListRoomsParams{
			Statuses:   apitypes.LifecycleStatusStrings(statuses),
			FloorID:    utils.UUIDFilter(in.FloorID),
			BuildingID: utils.UUIDFilter(in.BuildingID),
			RoomTypeID: utils.UUIDFilter(in.RoomTypeID),
		})
		if err != nil {
			return nil, huma.Error500InternalServerError("room list failed")
		}

		result := make([]RoomResponse, 0, len(rows))
		for _, row := range rows {
			body, err := roomResponse(gen.GetRoomRow(row))
			if err != nil {
				return nil, huma.Error500InternalServerError("room list failed")
			}

			result = append(result, body)
		}

		return &ListRoomsOutput{Body: result}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "create-room",
		Method:        http.MethodPost,
		Path:          "/api/rooms",
		Summary:       "Creates a room on a floor",
		Tags:          []string{"rooms"},
		DefaultStatus: http.StatusCreated,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *CreateRoomInput) (*RoomOutput, error) {
		outline, err := apitypes.MultiPolygonGeoJSON(in.Body.Outline)
		if err != nil {
			return nil, huma.Error500InternalServerError("room creation failed")
		}

		id, err := q.CreateRoom(ctx, gen.CreateRoomParams{
			FloorID:     in.Body.FloorID,
			RoomTypeID:  in.Body.RoomTypeID,
			Name:        in.Body.Name,
			Number:      in.Body.Number,
			Description: in.Body.Description,
			Department:  in.Body.Department,
			Notes:       in.Body.Notes,
			Outline:     outline,
			Status:      gen.LifecycleStatus(in.Body.Status),
		})
		if err != nil {
			if invalid := roomCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("room creation failed")
		}

		body, err := getRoomResponse(ctx, q, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("room creation failed")
		}

		return &RoomOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-room",
		Method:      http.MethodPut,
		Path:        "/api/rooms/{id}",
		Summary:     "Updates the room with the provided id",
		Tags:        []string{"rooms"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *UpdateRoomInput) (*RoomOutput, error) {
		outline, err := apitypes.MultiPolygonGeoJSON(in.Body.Outline)
		if err != nil {
			return nil, huma.Error500InternalServerError("room update failed")
		}

		id, err := q.UpdateRoom(ctx, gen.UpdateRoomParams{
			ID:          in.ID,
			RoomTypeID:  in.Body.RoomTypeID,
			Name:        in.Body.Name,
			Number:      in.Body.Number,
			Description: in.Body.Description,
			Department:  in.Body.Department,
			Notes:       in.Body.Notes,
			Outline:     outline,
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("room not found")
			}

			if invalid := roomCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("room update failed")
		}

		body, err := getRoomResponse(ctx, q, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("room update failed")
		}

		return &RoomOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-room-status",
		Method:      http.MethodPatch,
		Path:        "/api/rooms/{id}/status",
		Summary:     "Updates the status of the room with the provided id",
		Tags:        []string{"rooms"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *UpdateRoomStatusInput) (*RoomOutput, error) {
		id, err := q.UpdateRoomStatus(ctx, gen.UpdateRoomStatusParams{
			ID:     in.ID,
			Status: gen.LifecycleStatus(in.Body.Status),
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("room not found")
			}

			return nil, huma.Error500InternalServerError("room status update failed")
		}

		body, err := getRoomResponse(ctx, q, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("room status update failed")
		}

		return &RoomOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-room",
		Method:        http.MethodDelete,
		Path:          "/api/rooms/{id}",
		Summary:       "Deletes the room with the provided id",
		Description:   "Refused while a device is placed in the room.",
		Tags:          []string{"rooms"},
		DefaultStatus: http.StatusNoContent,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *DeleteRoomInput) (*struct{}, error) {
		devices, err := q.CountCurrentPlacementsInRoom(ctx, &in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("room deletion failed")
		}
		if devices > 0 {
			return nil, huma.Error409Conflict(fmt.Sprintf(
				"room still has %s; move them or remove them from the map first",
				text.Plural(devices, "device", "devices"),
			))
		}

		affected, err := q.DeleteRoom(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("room deletion failed")
		}

		if affected == 0 {
			return nil, huma.Error404NotFound("room not found")
		}

		return nil, nil
	})
}

// roomCheckError turns a constraint on `rooms` that the caller violated, or an
// outline PostGIS could not read, into a readable 422, and returns nil for
// anything else.
func roomCheckError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23503":
		switch pgErr.ConstraintName {
		case "room_room_type_fk":
			return huma.Error422UnprocessableEntity("room type not found")
		default:
			return huma.Error422UnprocessableEntity("floor not found")
		}
	case "23514":
		switch pgErr.ConstraintName {
		case "room_name_not_blank":
			return huma.Error422UnprocessableEntity("name cannot be blank")
		case "room_number_not_blank":
			return huma.Error422UnprocessableEntity("number cannot be blank")
		case "room_department_not_blank":
			return huma.Error422UnprocessableEntity("department cannot be blank")
		default:
			return huma.Error422UnprocessableEntity("outline is not a valid multipolygon")
		}
	case "22023", "XX000":
		return huma.Error422UnprocessableEntity("outline is not a valid multipolygon")
	default:
		return nil
	}
}

// getRoomResponse reads a room together with its floor, building and type. The
// writes only return the id, so they come through here too and answer in the
// same shape.
func getRoomResponse(ctx context.Context, q *gen.Queries, id uuid.UUID) (RoomResponse, error) {
	row, err := q.GetRoom(ctx, id)
	if err != nil {
		return RoomResponse{}, err
	}

	return roomResponse(row)
}

func roomResponse(row gen.GetRoomRow) (RoomResponse, error) {
	var outline *apitypes.MultiPolygon
	if row.Outline != "" {
		outline = &apitypes.MultiPolygon{}
		if err := json.Unmarshal([]byte(row.Outline), outline); err != nil {
			return RoomResponse{}, err
		}
	}

	var roomType *RoomTypeRef
	if row.RoomTypeID != nil && row.RoomTypeCode != nil {
		roomType = &RoomTypeRef{
			ID:   *row.RoomTypeID,
			Code: *row.RoomTypeCode,
			Name: *row.RoomTypeName,
			Icon: *row.RoomTypeIcon,
		}
	}

	return RoomResponse{
		ID:          row.ID,
		Floor:       FloorRef{ID: row.FloorID, Name: row.FloorName, Number: row.FloorNumber},
		Building:    BuildingRef{ID: row.BuildingID, Name: row.BuildingName},
		RoomType:    roomType,
		Name:        row.Name,
		Number:      row.Number,
		Description: row.Description,
		Department:  row.Department,
		Notes:       row.Notes,
		Outline:     outline,
		Status:      apitypes.LifecycleStatus(row.Status),
		CreatedAt:   row.CreatedAt,
		UpdatedAt:   row.UpdatedAt,
	}, nil
}
