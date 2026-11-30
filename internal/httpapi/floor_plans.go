package httpapi

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nimap-dev/nimap/internal/auth"
	"github.com/nimap-dev/nimap/internal/db/gen"
	"github.com/nimap-dev/nimap/internal/httpapi/apitypes"
	"github.com/nimap-dev/nimap/internal/media"
)

type LonLat struct {
	Lon float64 `json:"lon" minimum:"-180" maximum:"180"`
	Lat float64 `json:"lat" minimum:"-85" maximum:"85"`
}

type FloorPlanSource struct {
	AssetID     uuid.UUID `json:"assetId"`
	Filename    string    `json:"filename"`
	ContentType string    `json:"contentType"`
	Page        *int16    `json:"page,omitempty" doc:"The page of a PDF the plan was drawn from"`
}

type FloorPlanRaster struct {
	AssetID uuid.UUID `json:"assetId" doc:"The image the map draws; the plan-small variant of the asset is at most 4096 pixels on its longest edge"`
	Width   int32     `json:"width"`
	Height  int32     `json:"height"`
}

type FloorPlanGeoreference struct {
	Anchor    LonLat   `json:"anchor" doc:"Where the centre of the plan lies on the map"`
	Rotation  float64  `json:"rotation" doc:"Degrees clockwise from north"`
	PixelSize float64  `json:"pixelSize" doc:"Real metres covered by one pixel of the raster"`
	Corners   []LonLat `json:"corners" doc:"Corners of the raster on the map: top left, top right, bottom right, bottom left"`
}

type FloorPlanVersionResponse struct {
	ID           uuid.UUID                `json:"id"`
	FloorID      uuid.UUID                `json:"floorId"`
	Source       FloorPlanSource          `json:"source"`
	Raster       FloorPlanRaster          `json:"raster"`
	Georeference FloorPlanGeoreference    `json:"georeference"`
	Description  *string                  `json:"description,omitempty"`
	Status       apitypes.FloorPlanStatus `json:"status"`
	CreatedAt    time.Time                `json:"createdAt"`
	UpdatedAt    time.Time                `json:"updatedAt"`
	ActivatedAt  *time.Time               `json:"activatedAt,omitempty"`
}

type ListFloorPlanVersionsInput struct {
	FloorID uuid.UUID `path:"id"`
}

type FloorPlanVersionInput struct {
	ID uuid.UUID `path:"id"`
}

type CreateFloorPlanVersionRequest struct {
	SourceAssetID uuid.UUID `json:"sourceAssetId" doc:"An uploaded PDF, SVG or image"`
	Page          *int16    `json:"page,omitempty" minimum:"1" doc:"The page of a PDF to draw the plan from; defaults to the first"`
	Description   *string   `json:"description,omitempty" minLength:"1"`
}

type CreateFloorPlanVersionInput struct {
	FloorID uuid.UUID `path:"id"`
	Body    CreateFloorPlanVersionRequest
}

type UpdateFloorPlanGeoreferenceRequest struct {
	Anchor      LonLat  `json:"anchor" doc:"Where the centre of the plan lies on the map"`
	Rotation    float64 `json:"rotation" doc:"Degrees clockwise from north; any value is brought into 0 to 360"`
	PixelSize   float64 `json:"pixelSize" exclusiveMinimum:"0" doc:"Real metres covered by one pixel of the raster"`
	MoveObjects bool    `json:"moveObjects" doc:"On the active version, move the rooms of the floor along with the plan so they stay where they were drawn on it"`
}

type UpdateFloorPlanGeoreferenceInput struct {
	ID   uuid.UUID `path:"id"`
	Body UpdateFloorPlanGeoreferenceRequest
}

type FloorPlanVersionOutput struct {
	Body FloorPlanVersionResponse
}

type ListFloorPlanVersionsOutput struct {
	Body []FloorPlanVersionResponse
}

type AssetPagesInput struct {
	ID uuid.UUID `path:"id"`
}

type AssetPagesResponse struct {
	PageCount int `json:"pageCount" doc:"Pages a floor plan can be drawn from; only a PDF has more than one"`
}

type AssetPagesOutput struct {
	Body AssetPagesResponse
}

type AssetPageInput struct {
	ID   uuid.UUID `path:"id"`
	Page int       `path:"page" minimum:"1"`
}

func RegisterFloorPlans(api huma.API, q *gen.Queries, pool *pgxpool.Pool, store *media.Store) {
	huma.Register(api, huma.Operation{
		OperationID: "get-asset-pages",
		Method:      http.MethodGet,
		Path:        "/api/assets/{id}/pages",
		Summary:     "Counts the pages a floor plan can be drawn from in the asset with the provided id",
		Tags:        []string{"floor-plans"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *AssetPagesInput) (*AssetPagesOutput, error) {
		asset, err := q.GetAsset(ctx, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("asset not found")
			}

			return nil, huma.Error500InternalServerError("page count failed")
		}

		count, err := store.PageCount(ctx, asset.StoragePath, asset.ContentType)
		if err != nil {
			return nil, planRenderError(ctx, err, "page count failed")
		}

		return &AssetPagesOutput{Body: AssetPagesResponse{PageCount: count}}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-asset-page",
		Method:      http.MethodGet,
		Path:        "/api/assets/{id}/pages/{page}",
		Summary:     "Returns a small PNG of one page of a PDF or SVG asset, to choose a floor plan from",
		Tags:        []string{"floor-plans"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
		Responses: map[string]*huma.Response{
			"200": {
				Description: "The page",
				Content: map[string]*huma.MediaType{
					"image/png": {Schema: &huma.Schema{Type: "string", Format: "binary"}},
				},
			},
		},
	}, func(ctx context.Context, in *AssetPageInput) (*huma.StreamResponse, error) {
		asset, err := q.GetAsset(ctx, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("asset not found")
			}

			return nil, huma.Error500InternalServerError("page render failed")
		}

		count, err := store.PageCount(ctx, asset.StoragePath, asset.ContentType)
		if err != nil {
			return nil, planRenderError(ctx, err, "page render failed")
		}
		if in.Page > count {
			return nil, huma.Error404NotFound(fmt.Sprintf("the file has %d pages", count))
		}

		png, err := store.PagePreview(ctx, asset.StoragePath, asset.ContentType, in.Page)
		if err != nil {
			return nil, planRenderError(ctx, err, "page render failed")
		}

		return &huma.StreamResponse{Body: func(hctx huma.Context) {
			_, w := humachi.Unwrap(hctx)

			w.Header().Set("Content-Type", media.RenderedPlanType)
			w.Header().Set("Content-Length", strconv.Itoa(len(png)))
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
			w.Write(png)
		}}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "list-floor-plan-versions",
		Method:      http.MethodGet,
		Path:        "/api/floors/{id}/plan-versions",
		Summary:     "Returns the floor plan versions of the floor with the provided id, newest first",
		Tags:        []string{"floor-plans"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *ListFloorPlanVersionsInput) (*ListFloorPlanVersionsOutput, error) {
		rows, err := q.ListFloorPlanVersions(ctx, in.FloorID)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan list failed")
		}

		body := make([]FloorPlanVersionResponse, len(rows))
		for i, row := range rows {
			body[i] = floorPlanVersionResponse(gen.GetFloorPlanVersionRow(row))
		}

		return &ListFloorPlanVersionsOutput{Body: body}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "get-floor-plan-version",
		Method:      http.MethodGet,
		Path:        "/api/plan-versions/{id}",
		Summary:     "Returns the floor plan version with the provided id",
		Tags:        []string{"floor-plans"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.ReadRecords},
	}, func(ctx context.Context, in *FloorPlanVersionInput) (*FloorPlanVersionOutput, error) {
		row, err := q.GetFloorPlanVersion(ctx, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor plan version not found")
			}

			return nil, huma.Error500InternalServerError("floor plan get failed")
		}

		return &FloorPlanVersionOutput{Body: floorPlanVersionResponse(row)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "create-floor-plan-version",
		Method:      http.MethodPost,
		Path:        "/api/floors/{id}/plan-versions",
		Summary:     "Draws a new draft floor plan version from an uploaded file",
		Description: "The draft starts where the active version lies, at the same real size, or " +
			"otherwise over the building. It becomes the floor's plan only once activated.",
		Tags:          []string{"floor-plans"},
		DefaultStatus: http.StatusCreated,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *CreateFloorPlanVersionInput) (*FloorPlanVersionOutput, error) {
		source, err := q.GetAsset(ctx, in.Body.SourceAssetID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error422UnprocessableEntity("source file not found",
					&huma.ErrorDetail{Location: "body.sourceAssetId", Message: "no such asset"})
			}

			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}

		extent, err := q.GetFloorBuildingExtent(ctx, in.FloorID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor not found")
			}

			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}

		pageCount, err := store.PageCount(ctx, source.StoragePath, source.ContentType)
		if err != nil {
			return nil, planRenderError(ctx, err, "floor plan creation failed")
		}

		var page *int16
		if source.ContentType == "application/pdf" {
			chosen := int16(1)
			if in.Body.Page != nil {
				chosen = *in.Body.Page
			}
			if int(chosen) > pageCount {
				return nil, huma.Error422UnprocessableEntity(
					fmt.Sprintf("the file has %d pages", pageCount),
					&huma.ErrorDetail{Location: "body.page", Message: "no such page"})
			}
			page = &chosen
		}

		renderPage := 1
		if page != nil {
			renderPage = int(*page)
		}
		raster, err := store.RenderPlan(ctx, source.StoragePath, source.ContentType, renderPage)
		if err != nil {
			return nil, planRenderError(ctx, err, "floor plan creation failed")
		}

		saved := false
		defer func() {
			if !saved && raster.New {
				store.Remove(raster.StoragePath)
			}
		}()

		var place placement
		if activeID, err := q.GetActiveFloorPlanVersionID(ctx, in.FloorID); err == nil {
			active, err := q.GetFloorPlanVersion(ctx, activeID)
			if err != nil {
				return nil, huma.Error500InternalServerError("floor plan creation failed")
			}

			place = placementOf(active)
			if active.RasterWidth != nil && *active.RasterWidth > 0 {
				place.pixelSize *= float64(*active.RasterWidth) / float64(raster.Width)
			}
		} else if errors.Is(err, pgx.ErrNoRows) {
			scale := math.Cos(extent.CenterLat * math.Pi / 180)
			place = placement{
				lon: extent.CenterLon,
				lat: extent.CenterLat,
				pixelSize: max(
					extent.Width*scale/float64(raster.Width),
					extent.Height*scale/float64(raster.Height),
				),
			}
		} else {
			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}
		if !(place.pixelSize > 0) {
			place.pixelSize = 0.01
		}

		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}
		defer tx.Rollback(ctx)
		qtx := q.WithTx(tx)

		rasterID := source.ID
		if raster.New {
			name := strings.TrimSuffix(source.OriginalFilename, filepath.Ext(source.OriginalFilename))
			if page != nil && pageCount > 1 {
				name += fmt.Sprintf(" (page %d)", *page)
			}
			name += ".png"

			width, height := int32(raster.Width), int32(raster.Height)
			asset, err := qtx.CreateAsset(ctx, gen.CreateAssetParams{
				StoragePath:      raster.StoragePath,
				Title:            name,
				OriginalFilename: name,
				ContentType:      media.RenderedPlanType,
				Type:             gen.AssetTypeImage,
				ByteSize:         raster.ByteSize,
				Checksum:         raster.Checksum,
				Width:            &width,
				Height:           &height,
			})
			if err != nil {
				return nil, huma.Error500InternalServerError("floor plan creation failed")
			}
			rasterID = asset.ID
		}

		id, err := qtx.CreateFloorPlanVersion(ctx, gen.CreateFloorPlanVersionParams{
			FloorID:       in.FloorID,
			SourceAssetID: source.ID,
			SourcePage:    page,
			RasterAssetID: rasterID,
			AnchorLon:     place.lon,
			AnchorLat:     place.lat,
			Rotation:      place.rotation,
			PixelSize:     place.pixelSize,
			Description:   in.Body.Description,
		})
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}

		row, err := qtx.GetFloorPlanVersion(ctx, id)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}

		if err := tx.Commit(ctx); err != nil {
			return nil, huma.Error500InternalServerError("floor plan creation failed")
		}
		saved = true

		return &FloorPlanVersionOutput{Body: floorPlanVersionResponse(row)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "update-floor-plan-georeference",
		Method:      http.MethodPut,
		Path:        "/api/plan-versions/{id}/georeference",
		Summary:     "Places the floor plan version with the provided id on the map",
		Description: "An archived version keeps where it was and is refused.",
		Tags:        []string{"floor-plans"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *UpdateFloorPlanGeoreferenceInput) (*FloorPlanVersionOutput, error) {
		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan georeference failed")
		}
		defer tx.Rollback(ctx)
		qtx := q.WithTx(tx)

		current, err := qtx.GetFloorPlanVersion(ctx, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor plan version not found")
			}

			return nil, huma.Error500InternalServerError("floor plan georeference failed")
		}
		if current.Status == gen.FloorPlanStatusArchived {
			return nil, huma.Error409Conflict("an archived floor plan version cannot be moved")
		}

		next := placement{
			lon:       in.Body.Anchor.Lon,
			lat:       in.Body.Anchor.Lat,
			rotation:  math.Mod(math.Mod(in.Body.Rotation, 360)+360, 360),
			pixelSize: in.Body.PixelSize,
		}
		if math.IsNaN(next.rotation) || math.IsInf(next.rotation, 0) {
			return nil, huma.Error422UnprocessableEntity("rotation must be a finite number")
		}

		if current.Status == gen.FloorPlanStatusActive && in.Body.MoveObjects {
			a, b, d, e, xOffset, yOffset := placementOf(current).shiftTo(next)

			_, err := qtx.MoveRoomsOnFloor(ctx, gen.MoveRoomsOnFloorParams{
				FloorID: current.FloorID,
				A:       a,
				B:       b,
				D:       d,
				E:       e,
				XOffset: xOffset,
				YOffset: yOffset,
			})
			if err != nil {
				return nil, huma.Error500InternalServerError("floor plan georeference failed")
			}

			_, err = qtx.MoveDevicesOnFloor(ctx, gen.MoveDevicesOnFloorParams{
				FloorID: current.FloorID,
				A:       a,
				B:       b,
				D:       d,
				E:       e,
				XOffset: xOffset,
				YOffset: yOffset,
			})
			if err != nil {
				return nil, huma.Error500InternalServerError("floor plan georeference failed")
			}
		}

		_, err = qtx.UpdateFloorPlanGeoreference(ctx, gen.UpdateFloorPlanGeoreferenceParams{
			ID:        in.ID,
			AnchorLon: next.lon,
			AnchorLat: next.lat,
			Rotation:  next.rotation,
			PixelSize: next.pixelSize,
		})
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan georeference failed")
		}

		row, err := qtx.GetFloorPlanVersion(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan georeference failed")
		}

		if err := tx.Commit(ctx); err != nil {
			return nil, huma.Error500InternalServerError("floor plan georeference failed")
		}

		return &FloorPlanVersionOutput{Body: floorPlanVersionResponse(row)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "activate-floor-plan-version",
		Method:      http.MethodPost,
		Path:        "/api/plan-versions/{id}/activate",
		Summary:     "Makes the draft floor plan version with the provided id the floor's plan",
		Description: "The version that was active until now is archived.",
		Tags:        []string{"floor-plans"},
		Metadata:    map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *FloorPlanVersionInput) (*FloorPlanVersionOutput, error) {
		tx, err := pool.Begin(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan activation failed")
		}
		defer tx.Rollback(ctx)
		qtx := q.WithTx(tx)

		current, err := qtx.GetFloorPlanVersion(ctx, in.ID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error404NotFound("floor plan version not found")
			}

			return nil, huma.Error500InternalServerError("floor plan activation failed")
		}
		if current.Status != gen.FloorPlanStatusDraft {
			return nil, huma.Error409Conflict("only a draft floor plan version can be activated")
		}

		if _, err := qtx.ArchiveActiveFloorPlanVersion(ctx, current.FloorID); err != nil {
			return nil, huma.Error500InternalServerError("floor plan activation failed")
		}
		if _, err := qtx.ActivateFloorPlanVersion(ctx, in.ID); err != nil {
			return nil, huma.Error500InternalServerError("floor plan activation failed")
		}

		row, err := qtx.GetFloorPlanVersion(ctx, in.ID)
		if err != nil {
			return nil, huma.Error500InternalServerError("floor plan activation failed")
		}

		if err := tx.Commit(ctx); err != nil {
			return nil, huma.Error500InternalServerError("floor plan activation failed")
		}

		return &FloorPlanVersionOutput{Body: floorPlanVersionResponse(row)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID:   "delete-floor-plan-version",
		Method:        http.MethodDelete,
		Path:          "/api/plan-versions/{id}",
		Summary:       "Deletes the draft floor plan version with the provided id",
		Description:   "Active and archived versions are the floor's history and are refused.",
		Tags:          []string{"floor-plans"},
		DefaultStatus: http.StatusNoContent,
		Metadata:      map[string]any{requirePermissionMetaKey: auth.WriteRecords},
	}, func(ctx context.Context, in *FloorPlanVersionInput) (*struct{}, error) {
		deleted, err := q.DeleteDraftFloorPlanVersion(ctx, in.ID)
		if err != nil {
			if !errors.Is(err, pgx.ErrNoRows) {
				return nil, huma.Error500InternalServerError("floor plan deletion failed")
			}

			if _, err := q.GetFloorPlanVersion(ctx, in.ID); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return nil, huma.Error404NotFound("floor plan version not found")
				}

				return nil, huma.Error500InternalServerError("floor plan deletion failed")
			}

			return nil, huma.Error409Conflict("only a draft floor plan version can be deleted")
		}

		if err := deleteAssetIfUnreferenced(ctx, q, store, deleted.RasterAssetID); err != nil {
			return nil, err
		}
		if deleted.SourceAssetID != deleted.RasterAssetID {
			if err := deleteAssetIfUnreferenced(ctx, q, store, deleted.SourceAssetID); err != nil {
				return nil, err
			}
		}

		return nil, nil
	})
}

// planRenderError turns a failure to read or draw a plan source into a
// readable 4xx, or a 500 for anything the file itself is not to blame for.
func planRenderError(ctx context.Context, err error, failure string) error {
	switch {
	case errors.Is(err, media.ErrNoRenderer):
		slog.WarnContext(ctx, "floor plan conversion needs mutool", "err", err)
		return huma.Error422UnprocessableEntity(
			"PDF and SVG floor plans cannot be converted here because mutool is not installed on the server")
	case errors.Is(err, media.ErrNotAPlan),
		errors.Is(err, media.ErrBadPage),
		errors.Is(err, media.ErrNotAnImage),
		errors.Is(err, media.ErrImageTooLarge):
		slog.InfoContext(ctx, "floor plan source refused", "err", err)
		return huma.Error422UnprocessableEntity(
			"that file cannot be used as a floor plan; use a PDF, an SVG drawing or an image")
	default:
		slog.ErrorContext(ctx, "floor plan render failed", "err", err)
		return huma.Error500InternalServerError(failure)
	}
}

const earthRadius = 6378137.0

func toMercator(lon, lat float64) (float64, float64) {
	return earthRadius * lon * math.Pi / 180,
		earthRadius * math.Log(math.Tan(math.Pi/4+lat*math.Pi/360))
}

func fromMercator(x, y float64) (float64, float64) {
	return x / earthRadius * 180 / math.Pi,
		(2*math.Atan(math.Exp(y/earthRadius)) - math.Pi/2) * 180 / math.Pi
}

// placement is where a plan lies: its centre on the map, its rotation
// clockwise from north and the real metres one of its pixels covers.
type placement struct {
	lon, lat, rotation, pixelSize float64
}

func placementOf(row gen.GetFloorPlanVersionRow) placement {
	return placement{
		lon:       row.AnchorLon,
		lat:       row.AnchorLat,
		rotation:  row.Rotation,
		pixelSize: row.PixelSize,
	}
}

// mercatorPixel is the Web Mercator metres one pixel covers, which grow away
// from the equator.
func (p placement) mercatorPixel() float64 {
	return p.pixelSize / math.Cos(p.lat*math.Pi/180)
}

// project finds where a pixel of a width by height raster lies on the map.
func (p placement) project(px, py, width, height float64) LonLat {
	k := p.mercatorPixel()
	ax, ay := toMercator(p.lon, p.lat)
	dx, dy := k*(px-width/2), -k*(py-height/2)

	sin, cos := math.Sincos(p.rotation * math.Pi / 180)
	lon, lat := fromMercator(ax+dx*cos+dy*sin, ay-dx*sin+dy*cos)

	return LonLat{Lon: lon, Lat: lat}
}

// shiftTo is the Web Mercator affine transform, in ST_Affine's terms, that
// carries whatever lay on the plan at p to the same spot on it at next.
func (p placement) shiftTo(next placement) (a, b, d, e, xOffset, yOffset float64) {
	scale := next.mercatorPixel() / p.mercatorPixel()
	sin, cos := math.Sincos((next.rotation - p.rotation) * math.Pi / 180)

	a, b = scale*cos, scale*sin
	d, e = -scale*sin, scale*cos

	fromX, fromY := toMercator(p.lon, p.lat)
	toX, toY := toMercator(next.lon, next.lat)

	return a, b, d, e, toX - (a*fromX + b*fromY), toY - (d*fromX + e*fromY)
}

func floorPlanVersionResponse(row gen.GetFloorPlanVersionRow) FloorPlanVersionResponse {
	var width, height int32
	if row.RasterWidth != nil && row.RasterHeight != nil {
		width, height = *row.RasterWidth, *row.RasterHeight
	}

	place := placementOf(row)
	w, h := float64(width), float64(height)

	return FloorPlanVersionResponse{
		ID:      row.ID,
		FloorID: row.FloorID,
		Source: FloorPlanSource{
			AssetID:     row.SourceAssetID,
			Filename:    row.SourceFilename,
			ContentType: row.SourceContentType,
			Page:        row.SourcePage,
		},
		Raster: FloorPlanRaster{
			AssetID: row.RasterAssetID,
			Width:   width,
			Height:  height,
		},
		Georeference: FloorPlanGeoreference{
			Anchor:    LonLat{Lon: row.AnchorLon, Lat: row.AnchorLat},
			Rotation:  row.Rotation,
			PixelSize: row.PixelSize,
			Corners: []LonLat{
				place.project(0, 0, w, h),
				place.project(w, 0, w, h),
				place.project(w, h, w, h),
				place.project(0, h, w, h),
			},
		},
		Description: row.Description,
		Status:      apitypes.FloorPlanStatus(row.Status),
		CreatedAt:   row.CreatedAt,
		UpdatedAt:   row.UpdatedAt,
		ActivatedAt: row.ActivatedAt,
	}
}
