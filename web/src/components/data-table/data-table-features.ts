import {
  columnFilteringFeature,
  columnVisibilityFeature,
  constructSortFn,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  rowSelectionFeature,
  rowSortingFeature,
  rowPaginationFeature,
  sortFn_alphanumeric,
  sortFn_datetime,
  tableFeatures,
} from '@tanstack/react-table'
import type { Row, RowData } from '@tanstack/react-table'
import { compareText, normalizeForSearch } from '#/lib/utils'

export interface DataTableColumnMeta {
  /** Fixed track width, e.g. "7.5rem". Columns without one split what's left. */
  width?: string
  minWidth?: string
  /** Extra classes for this column's <th> and <td>. */
  className?: string
}

export const DEFAULT_MIN_COLUMN_WIDTH = '10rem'

// New in v9: declare the features this table uses — anything you don't
// register is tree-shaken out of the bundle.
export const features = tableFeatures({
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  columnMeta: {} as DataTableColumnMeta,
  columnFilteringFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    // Sorts by the interface language, which the built-in text sort ignores.
    text: constructSortFn({
      resolveDataValue: (value: unknown) =>
        value === null || value === undefined ? '' : String(value),
      sort: (a: string, b: string) => compareText(a, b),
    }),
    datetime: sortFn_datetime,
  },
})

// Pass this as the first generic argument to `ColumnDef`, `Column`, `Table`,
// and `Row` so each type knows which feature APIs are available.
export type DataTableFeatures = typeof features

/**
 * A search column's `filterFn`: keeps a row when any of its texts contains
 * what was typed, ignoring case and diacritics. Missing texts never match.
 */
export function searchTexts<TData extends RowData>(
  texts: (row: TData) => Array<string | null | undefined>,
) {
  return (
    row: Row<DataTableFeatures, TData>,
    _columnId: string,
    filterValue: unknown,
  ) => {
    const query = normalizeForSearch(String(filterValue))

    return texts(row.original).some(
      (text) => text != null && normalizeForSearch(text).includes(query),
    )
  }
}
