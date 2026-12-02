package apitypes

import "github.com/danielgtaylor/huma/v2"

type TagKind string

const (
	TagKindDevice       TagKind = "device"
	TagKindDeviceModel  TagKind = "device_model"
	TagKindManufacturer TagKind = "manufacturer"
)

var TagKinds = []TagKind{
	TagKindDevice,
	TagKindDeviceModel,
	TagKindManufacturer,
}

func (TagKind) Schema(r huma.Registry) *huma.Schema {
	values := make([]any, len(TagKinds))
	for i, kind := range TagKinds {
		values[i] = string(kind)
	}

	return &huma.Schema{
		Type: huma.TypeString,
		Enum: values,
	}
}

type TagColor string

var TagColors = []TagColor{
	"gray",
	"red",
	"orange",
	"amber",
	"yellow",
	"lime",
	"green",
	"emerald",
	"teal",
	"cyan",
	"sky",
	"blue",
	"indigo",
	"violet",
	"purple",
	"fuchsia",
	"pink",
}

func (TagColor) Schema(r huma.Registry) *huma.Schema {
	values := make([]any, len(TagColors))
	for i, color := range TagColors {
		values[i] = string(color)
	}

	return &huma.Schema{
		Type: huma.TypeString,
		Enum: values,
	}
}
