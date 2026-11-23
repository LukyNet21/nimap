package httpapi

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
)

type RoomTypeResponse struct {
	ID        uuid.UUID `json:"id"`
	Code      string    `json:"code"`
	Name      string    `json:"name"`
	Icon      string    `json:"icon" doc:"A lucide icon name"`
	SortOrder int16     `json:"sortOrder"`
}

type ListRoomTypesOutput struct {
	Body []RoomTypeResponse
}

func RegisterRoomTypes(api huma.API, q *gen.Queries) {
	huma.Register(api, huma.Operation{
		OperationID: "list-room-types",
		Method:      http.MethodGet,
		Path:        "/api/room-types",
		Summary:     "Returns all room types",
		Tags:        []string{"room-types"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, _ *struct{}) (*ListRoomTypesOutput, error) {
		roomTypes, err := q.ListRoomTypes(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("room type list failed")
		}

		out := make([]RoomTypeResponse, 0, len(roomTypes))
		for _, rt := range roomTypes {
			out = append(out, RoomTypeResponse{
				ID:        rt.ID,
				Code:      rt.Code,
				Name:      rt.Name,
				Icon:      rt.Icon,
				SortOrder: rt.SortOrder,
			})
		}

		return &ListRoomTypesOutput{Body: out}, nil
	})
}
