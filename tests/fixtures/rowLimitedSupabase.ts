import { vi } from "vitest";

/** The most rows the hosted Supabase API returns for one request. */
export const SUPABASE_RESPONSE_ROW_LIMIT = 1000;

/** `id` is a number for generated whole-number keys and a string for UUID keys. */
export type RowLimitedTableRow = Record<string, unknown> & {
	id: string | number;
};

type DatabaseError = { code?: string; message: string };

export type RowLimitedQuery = {
	table: string;
	columns: string;
	inFilters: Array<{ column: string; values: unknown[] }>;
	afterId: string | number | null;
	limit: number | null;
};

const compareValues = (left: unknown, right: unknown) => {
	if (typeof left === "number" && typeof right === "number") {
		return left - right;
	}
	const leftText = String(left ?? "");
	const rightText = String(right ?? "");
	return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
};

/**
 * A Supabase client double over in-memory tables. Like the hosted API it answers a
 * request with at most 1,000 rows and no sign that more exist, so a test can prove
 * that a reader pages instead of trusting one response.
 */
export const createRowLimitedSupabase = (
	tables: Record<string, RowLimitedTableRow[]>,
	options: { failures?: Record<string, DatabaseError> } = {},
) => {
	const queries: RowLimitedQuery[] = [];

	const from = vi.fn((table: string) => {
		const query: RowLimitedQuery = {
			table,
			columns: "",
			inFilters: [],
			afterId: null,
			limit: null,
		};
		queries.push(query);
		const filters: Array<(row: RowLimitedTableRow) => boolean> = [];
		const ordering: Array<{ column: string; ascending: boolean }> = [];

		const execute = () => {
			const failure = options.failures?.[table];
			if (failure) return { data: null, error: failure };
			const rows = (tables[table] ?? [])
				.filter((row) => filters.every((filter) => filter(row)))
				.sort((left, right) => {
					for (const { column, ascending } of ordering) {
						const order = compareValues(left[column], right[column]);
						if (order !== 0) return ascending ? order : -order;
					}
					return 0;
				});
			const limit = Math.min(
				query.limit ?? SUPABASE_RESPONSE_ROW_LIMIT,
				SUPABASE_RESPONSE_ROW_LIMIT,
			);
			return { data: rows.slice(0, limit), error: null };
		};

		const builder = {
			select: (columns: string) => {
				query.columns = columns;
				return builder;
			},
			in: (column: string, values: unknown[]) => {
				query.inFilters.push({ column, values: [...values] });
				filters.push((row) => values.includes(row[column]));
				return builder;
			},
			eq: (column: string, value: unknown) => {
				filters.push((row) => row[column] === value);
				return builder;
			},
			gt: (column: string, value: string | number) => {
				if (column === "id") query.afterId = value;
				filters.push((row) => compareValues(row[column], value) > 0);
				return builder;
			},
			order: (column: string, orderOptions?: { ascending?: boolean }) => {
				ordering.push({ column, ascending: orderOptions?.ascending ?? true });
				return builder;
			},
			limit: (count: number) => {
				query.limit = count;
				return builder;
			},
			abortSignal: () => builder,
			then: <Result>(
				resolve: (value: ReturnType<typeof execute>) => Result,
				reject?: (reason: unknown) => Result,
			) => Promise.resolve().then(execute).then(resolve, reject),
		};
		return builder;
	});

	return { client: { from }, from, queries };
};
