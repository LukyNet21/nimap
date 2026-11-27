package media

type Variant string

const (
	VariantOriginal  Variant = "original"
	VariantThumb     Variant = "thumb"
	VariantPreview   Variant = "preview"
	VariantPlanSmall Variant = "plan-small"
)

var derivedVariants = []Variant{VariantThumb, VariantPreview, VariantPlanSmall}

func (v Variant) ContentType() (string, bool) {
	switch v {
	case VariantThumb, VariantPreview:
		return "image/jpeg", true
	case VariantPlanSmall:
		return "image/png", true
	default:
		return "", false
	}
}

func (v Variant) extension() string {
	if v == VariantPlanSmall {
		return ".png"
	}

	return ".jpg"
}

func (v Variant) IsDerived() bool {
	return v != VariantOriginal
}
