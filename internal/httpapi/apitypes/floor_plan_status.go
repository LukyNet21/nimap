package apitypes

import "github.com/danielgtaylor/huma/v2"

type FloorPlanStatus string

const (
	FloorPlanStatusDraft    FloorPlanStatus = "draft"
	FloorPlanStatusActive   FloorPlanStatus = "active"
	FloorPlanStatusArchived FloorPlanStatus = "archived"
)

var FloorPlanStatuses = []FloorPlanStatus{
	FloorPlanStatusDraft,
	FloorPlanStatusActive,
	FloorPlanStatusArchived,
}

func (FloorPlanStatus) Schema(r huma.Registry) *huma.Schema {
	values := make([]any, len(FloorPlanStatuses))
	for i, status := range FloorPlanStatuses {
		values[i] = string(status)
	}

	return &huma.Schema{
		Type: huma.TypeString,
		Enum: values,
	}
}
