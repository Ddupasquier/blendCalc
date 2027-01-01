import { CLOUD_CURSOR_PAGE_SIZE, readAllCursorPages } from "./shared";

/** Parent IDs sent in one request, which keeps the request address short. */
export const PARENT_ID_BATCH_SIZE = 100;

/** Rows read per page; below the API's 1,000-row response limit. */
export const PARENT_BATCHED_ROW_PAGE_SIZE = CLOUD_CURSOR_PAGE_SIZE;

type ParentBatchedRowPage<Row> = {
	data: Row[] | null;
	error: unknown;
};

/**
 * Reads every child row of a set of parents, such as the nutrient rows of a list's
 * foods. The API answers one request with at most 1,000 rows and does not say that
 * more exist, so the parents are read in batches and each batch in pages.
 *
 * `readPage` must filter to the batch, select `id`, order by `id` ascending, start
 * after `afterId` when one is given, and limit the page to
 * `PARENT_BATCHED_ROW_PAGE_SIZE` rows. `id` is a number for the nutrient and
 * serving tables and a UUID string for the product field tables.
 */
export const readParentBatchedRows = async <
	Row extends { id: string | number },
>(
	parentIds: string[],
	readPage: (
		parentIdBatch: string[],
		afterId: Row["id"] | null,
	) => PromiseLike<ParentBatchedRowPage<Row>>,
): Promise<Row[]> => {
	const uniqueParentIds = [...new Set(parentIds.filter(Boolean))];
	const rows: Row[] = [];
	for (
		let index = 0;
		index < uniqueParentIds.length;
		index += PARENT_ID_BATCH_SIZE
	) {
		const parentIdBatch = uniqueParentIds.slice(
			index,
			index + PARENT_ID_BATCH_SIZE,
		);
		rows.push(
			...(await readAllCursorPages<Row, Row["id"]>(
				async (afterId) => await readPage(parentIdBatch, afterId),
			)),
		);
	}
	return rows;
};
