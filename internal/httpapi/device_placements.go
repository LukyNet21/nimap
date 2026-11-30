package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
	"github.com/nimap-dev/nimap/internal/httpapi/apitypes"
)

type SetDevicePlacementRequest struct {
	FloorID  uuid.UUID       `json:"floorId"`
	RoomID   *uuid.UUID      `json:"roomId,omitempty" doc:"A room on the same floor; leave it out for a device on the floor but in no room"`
	AutoRoom bool            `json:"autoRoom,omitempty" doc:"Put the device in whichever room of the floor covers the position, instead of giving roomId"`
	Position *apitypes.Point `json:"position,omitempty" doc:"Where on the floor, in [longitude, latitude]; leave it out when only the room is known"`
}

type SetDevicePlacementInput struct {
	ID   uuid.UUID `path:"id"`
	Body SetDevicePlacementRequest
}

type RemoveDevicePlacementInput struct {
	ID uuid.UUID `path:"id"`
}

type ListDevicePlacementsInput struct {
	ID uuid.UUID `path:"id"`
}

type DevicePlacementHistoryResponse struct {
	ID        uuid.UUID       `json:"id"`
	Floor     FloorRef        `json:"floor"`
	Building  BuildingRef     `json:"building"`
	Room      *RoomRef        `json:"room,omitempty"`
	Position  *apitypes.Point `json:"position,omitempty" doc:"The last position the device had while placed here"`
	PlacedAt  time.Time       `json:"placedAt"`
	RemovedAt *time.Time      `json:"removedAt,omitempty" doc:"When the device left; missing for where it is now"`
}

type ListDevicePlacementsOutput struct {
	Body []DevicePlacementHistoryResponse
}

func RegisterDevicePlacements(api huma.API, q *gen.Queries, pool *pgxpool.Pool) {
	huma.Register(api, huma.Operation{
		OperationID: "list-device-placements",
		Method:      http.MethodGet,
		Path:        "/api/devices/{id}/placements",
		Summary:     "Returns where the device has been, newest first",
		Description: "Each entry is a stay on one floor and in one room. Moving the position within them " +
			"changes the entry rather than adding one.",
		Tags:     []string{"devices"},
		Metadata: map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *ListDevicePlacementsInput) (*ListDevicePlacementsOutput, error) {
		rows, err := q.ListDevicePlacements(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("device placement history failed")
		}

		result := make([]DevicePlacementHistoryResponse, 0, len(rows))
		for _, row := range rows {
			entry := DevicePlacementHistoryResponse{
				ID:        row.ID,
				Floor:     FloorRef{ID: row.FloorID, Name: row.FloorName, Number: row.FloorNumber},
				Building:  BuildingRef{ID: row.BuildingID, Name: row.BuildingName},
				PlacedAt:  row.PlacedAt,
				RemovedAt: row.RemovedAt,
			}

			if row.RoomID != nil && row.RoomName != nil {
				entry.Room = &RoomRef{ID: *row.RoomID, Name: *row.RoomName, Number: row.RoomNumber}
			}

			if row.Position != "" {
				entry.Position = &apitypes.Point{}
				if err := json.Unmarshal([]byte(row.Position), entry.Position); err != nil {
					return nil, huma.Error500InternalServerError("device placement history failed")
				}
			}

			result = append(result, entry)
		}

		return &ListDevicePlacementsOutput{Body: result}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "set-device-placement",
		Method:      http.MethodPut,
		Path:        "/api/devices/{id}/placement",
		Summary:     "Places the device on a floor, optionally in a room and at a position",
		Description: "Moving the position within the same floor and room changes the current placement. " +
			"A different floor or room ends it and starts a new one, so the move stays in the device's history.",
		Tags:     []string{"devices"},
		Metadata: map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *SetDevicePlacementInput) (*DeviceOutput, error) {
		if in.Body.AutoRoom && in.Body.RoomID != nil {
			return nil, huma.Error422UnprocessableEntity("give roomId or autoRoom, not both")
		}
		if in.Body.AutoRoom && in.Body.Position == nil {
			return nil, huma.Error422UnprocessableEntity("autoRoom needs a position")
		}

		position, err := apitypes.PointGeoJSON(in.Body.Position)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity("position is not a valid point")
		}

		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("device placement failed")
		}
		defer tx.Rollback(ctx)

		qtx := q.WithTx(tx)

		roomID := in.Body.RoomID
		if in.Body.AutoRoom {
			id, err := qtx.FindRoomAtPoint(ctx, gen.FindRoomAtPointParams{
				FloorID:  in.Body.FloorID,
				Position: *position,
			})
			switch {
			case err == nil:
				roomID = &id
			case !errors.Is(err, pgx.ErrNoRows):
				if invalid := devicePlacementCheckError(err); invalid != nil {
					return nil, invalid
				}

				return nil, huma.Error500InternalServerError("device placement failed")
			}
		}

		current, err := qtx.LockCurrentDevicePlacement(ctx, in.ID)
		sameRoom := (current.RoomID == nil && roomID == nil) ||
			(current.RoomID != nil && roomID != nil && *current.RoomID == *roomID)
		switch {
		case err == nil && current.FloorID == in.Body.FloorID && sameRoom:
			_, err = qtx.UpdateDevicePlacementPosition(ctx, gen.UpdateDevicePlacementPositionParams{
				ID:       current.ID,
				Position: position,
			})
		case err == nil || errors.Is(err, pgx.ErrNoRows):
			if err == nil {
				_, err = qtx.EndDevicePlacement(ctx, in.ID)
				if err != nil {
					return nil, huma.Error500InternalServerError("device placement failed")
				}
			}

			_, err = qtx.CreateDevicePlacement(ctx, gen.CreateDevicePlacementParams{
				DeviceID: in.ID,
				FloorID:  in.Body.FloorID,
				RoomID:   roomID,
				Position: position,
			})
		}
		if err != nil {
			if invalid := devicePlacementCheckError(err); invalid != nil {
				return nil, invalid
			}

			return nil, huma.Error500InternalServerError("device placement failed")
		}

		if err := tx.Commit(ctx); err != nil {
			return nil, huma.Error500InternalServerError("device placement failed")
		}

		body, err := getDeviceResponse(ctx, q, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("device placement failed")
		}

		return &DeviceOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "remove-device-placement",
		Method:        http.MethodDelete,
		Path:          "/api/devices/{id}/placement",
		Summary:       "Removes the device from the map",
		Description:   "Ends the current placement only. The device, its data and its placement history stay.",
		Tags:          []string{"devices"},
		DefaultStatus: http.StatusNoContent,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *RemoveDevicePlacementInput) (*struct{}, error) {
		affected, err := q.EndDevicePlacement(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("device placement removal failed")
		}

		if affected == 0 {
			return nil, huma.Error404NotFound("device is not placed anywhere")
		}

		return nil, nil
	})
}

// devicePlacementCheckError turns a constraint on `device_placements` that the
// caller violated, or a position PostGIS could not read, into a readable 4xx,
// and returns nil for anything else.
func devicePlacementCheckError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23503":
		switch pgErr.ConstraintName {
		case "device_placement_device_fk":
			return huma.Error404NotFound("device not found")
		case "device_placement_floor_fk":
			return huma.Error422UnprocessableEntity(
				"floor not found",
				&huma.ErrorDetail{Location: "body.floorId", Message: "no such floor"},
			)
		default:
			return huma.Error422UnprocessableEntity(
				"room not found on this floor",
				&huma.ErrorDetail{Location: "body.roomId", Message: "no such room on the floor"},
			)
		}
	case "23514", "22023", "XX000":
		return huma.Error422UnprocessableEntity(
			"position is not a valid point",
			&huma.ErrorDetail{Location: "body.position", Message: "not a valid point"},
		)
	default:
		return nil
	}
}
