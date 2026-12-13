import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogMonitorRepository } from "../../supabase/functions/catalog-monitor/catalogMonitorRepository.ts";
import { runCatalogMonitor } from "../../supabase/functions/catalog-monitor/runCatalogMonitor.ts";
import { fetchSourcePolicyDocument } from "../../supabase/functions/catalog-monitor/sourcePolicyDocuments.ts";
import type {
	CatalogMonitorRunSummary,
	SourcePolicyDocumentClaim,
	SourcePolicyDocumentObservation,
} from "../../supabase/functions/catalog-monitor/types.ts";

const htmlResponse = (body: string, status = 200) =>
	new Response(body, {
		status,
		headers: { "content-type": "text/html; charset=utf-8" },
	});

const servePages = (pages: Record<string, () => Response>) => {
	const fetchMock = vi.fn(
		async (input: string | URL | Request, _init?: RequestInit) => {
			const page = pages[String(input)];
			if (!page) throw new Error(`Unexpected request to ${String(input)}`);
			return page();
		},
	);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
};

const readDocument = async (body: string, contentType = "text/html") => {
	servePages({
		"https://source.example/terms": () =>
			new Response(body, { headers: { "content-type": contentType } }),
	});
	return fetchSourcePolicyDocument("https://source.example/terms");
};

const readFailureCode = async (address: string) => {
	try {
		await fetchSourcePolicyDocument(address);
	} catch (error) {
		return (error as { code?: string }).code;
	}
	throw new Error("Expected the document check to fail");
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("watched source document checks", () => {
	it("hashes the readable main text and ignores page chrome and markup", async () => {
		const original = await readDocument(`<!doctype html>
			<html><head><title>Terms</title><script src="/app.3f2a.js"></script></head>
			<body>
				<nav><a href="/">Home</a></nav>
				<main id="content">
					<h1>Terms of use</h1>
					<p>Data are available under the <strong>Open&nbsp;Database</strong> License.</p>
					<p>Attribution is required &#8212; see &#x201C;credits&#x201D;.</p>
				</main>
				<aside>Latest news: 12 new releases</aside>
				<footer>&copy; 2026</footer>
			</body></html>`);
		const restyled = await readDocument(`<html><body class="dark">
			<header>Updated menu</header>
			<main data-build="9c1d">
				<h1 class="title">Terms of use</h1><p>Data are available under the
				<b>Open Database</b>   License.</p>
				<p>Attribution is required — see “credits”.</p>
				<script>window.analytics = { seed: 81723 };</script>
			</main>
			<aside>Latest news: 14 new releases</aside>
			<footer>&copy; 2027</footer>
		</body></html>`);

		expect(original.normalizedText).toBe(
			[
				"Terms of use",
				"Data are available under the Open Database License.",
				"Attribution is required — see “credits”.",
			].join("\n"),
		);
		expect(original.contentSha256).toMatch(/^[0-9a-f]{64}$/);
		expect(restyled.contentSha256).toBe(original.contentSha256);
	});

	it("reports a changed sentence as a different version", async () => {
		const before = await readDocument(
			"<main><p>Attribution is required.</p></main>",
		);
		const after = await readDocument(
			"<main><p>Attribution and share-alike are required.</p></main>",
		);

		expect(after.contentSha256).not.toBe(before.contentSha256);
	});

	it("keeps format-definition indentation while ignoring line endings", async () => {
		const original = await readDocument(
			"properties:\n  recall_number:\n    type: string\n",
			"text/yaml",
		);
		const windowsLineEndings = await readDocument(
			"properties:\r\n  recall_number:  \r\n\r\n    type: string\r\n",
			"text/yaml",
		);
		const movedField = await readDocument(
			"properties:\n  recall_number:\n  type: string\n",
			"text/yaml",
		);

		expect(original.normalizedText).toBe(
			"properties:\n  recall_number:\n    type: string",
		);
		expect(windowsLineEndings.contentSha256).toBe(original.contentSha256);
		expect(movedField.contentSha256).not.toBe(original.contentSha256);
	});

	it("follows same-host HTTPS redirects and records the final address", async () => {
		const fetchMock = servePages({
			"https://fdc.example/data-documentation.html": () =>
				new Response(null, {
					status: 301,
					headers: { location: "/data-documentation/" },
				}),
			"https://fdc.example/data-documentation/": () =>
				htmlResponse("<main><p>Public domain data.</p></main>"),
		});

		const observation = await fetchSourcePolicyDocument(
			"https://fdc.example/data-documentation.html",
		);

		expect(observation).toMatchObject<Partial<SourcePolicyDocumentObservation>>(
			{
				httpStatus: 200,
				finalUrl: "https://fdc.example/data-documentation/",
				contentType: "text/html",
				normalizedText: "Public domain data.",
			},
		);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
	});

	it("reports redirects to another host or plain HTTP for review", async () => {
		servePages({
			"https://colacloud.example/docs": () =>
				new Response(null, {
					status: 302,
					headers: { location: "https://docs.colacloud.example/introduction" },
				}),
			"https://source.example/terms": () =>
				new Response(null, {
					status: 301,
					headers: { location: "http://source.example/terms" },
				}),
		});

		await expect(
			readFailureCode("https://colacloud.example/docs"),
		).resolves.toBe("redirect_not_allowed");
		await expect(readFailureCode("https://source.example/terms")).resolves.toBe(
			"redirect_not_allowed",
		);
	});

	it("maps provider responses and timeouts to safe error codes", async () => {
		servePages({
			"https://source.example/denied": () => htmlResponse("Forbidden", 403),
			"https://source.example/moved": () => htmlResponse("Not found", 404),
			"https://source.example/busy": () => htmlResponse("Slow down", 429),
			"https://source.example/down": () => htmlResponse("Unavailable", 503),
			"https://source.example/odd": () => htmlResponse("Bad request", 400),
			"https://source.example/slow": () => {
				throw Object.assign(
					new Error("The operation was aborted due to timeout"),
					{
						name: "TimeoutError",
					},
				);
			},
		});

		await expect(
			readFailureCode("https://source.example/denied"),
		).resolves.toBe("access_denied");
		await expect(readFailureCode("https://source.example/moved")).resolves.toBe(
			"not_found",
		);
		await expect(readFailureCode("https://source.example/busy")).resolves.toBe(
			"rate_limited",
		);
		await expect(readFailureCode("https://source.example/down")).resolves.toBe(
			"provider_unavailable",
		);
		await expect(readFailureCode("https://source.example/odd")).resolves.toBe(
			"invalid_response",
		);
		await expect(readFailureCode("https://source.example/slow")).resolves.toBe(
			"request_timed_out",
		);
	});

	it("rejects binary, oversized and empty documents", async () => {
		servePages({
			"https://source.example/terms.pdf": () =>
				new Response("%PDF-1.7", {
					headers: { "content-type": "application/pdf" },
				}),
			"https://source.example/declared-large": () =>
				new Response("small", {
					headers: {
						"content-type": "text/plain",
						"content-length": String(3 * 1024 * 1024),
					},
				}),
			"https://source.example/streamed-large": () =>
				new Response("a".repeat(2 * 1024 * 1024 + 1), {
					headers: { "content-type": "text/plain" },
				}),
			"https://source.example/empty": () =>
				htmlResponse("<main><script>render()</script></main>"),
		});

		await expect(
			readFailureCode("https://source.example/terms.pdf"),
		).resolves.toBe("unsupported_content");
		await expect(
			readFailureCode("https://source.example/declared-large"),
		).resolves.toBe("response_too_large");
		await expect(
			readFailureCode("https://source.example/streamed-large"),
		).resolves.toBe("response_too_large");
		await expect(readFailureCode("https://source.example/empty")).resolves.toBe(
			"empty_document",
		);
	});
});

describe("catalog monitor source document phase", () => {
	const claims: SourcePolicyDocumentClaim[] = [
		{
			document_id: "00000000-0000-4000-8000-000000000001",
			source_key: "usda",
			document_kind: "terms",
			url: "https://fdc.example/terms",
			claim_token: "00000000-0000-4000-8000-0000000000a1",
		},
		{
			document_id: "00000000-0000-4000-8000-000000000002",
			source_key: "cola-cloud",
			document_kind: "terms",
			url: "https://colacloud.example/terms",
			claim_token: "00000000-0000-4000-8000-0000000000a2",
		},
	];

	const createRepository = (options: { claimFails?: boolean } = {}) => {
		const finishedRuns: CatalogMonitorRunSummary[] = [];
		const completions: Array<{
			documentId: string;
			observation: SourcePolicyDocumentObservation | null;
			errorCode?: string;
		}> = [];
		const repository = {
			readSettings: async () => ({
				enabled: true,
				product_batch_size: 5,
				safety_alert_page_size: 50,
			}),
			startRun: async () => "run-1",
			claimSafetyAlertSources: async () => [],
			claimProductJobs: async () => [],
			claimSourcePolicyDocuments: async () => {
				if (options.claimFails) throw new Error("function does not exist");
				return claims;
			},
			completeSourcePolicyDocument: async (
				claim: SourcePolicyDocumentClaim,
				observation: SourcePolicyDocumentObservation | null,
				errorCode?: string,
			) => {
				completions.push({
					documentId: claim.document_id,
					observation,
					errorCode,
				});
				return observation ? "changed" : "unavailable";
			},
			finishRun: async (_runId: string, summary: CatalogMonitorRunSummary) => {
				finishedRuns.push(structuredClone(summary));
			},
		};
		return {
			repository: repository as unknown as CatalogMonitorRepository,
			finishedRuns,
			completions,
		};
	};

	it("checks claimed documents and records each failure without stopping the run", async () => {
		servePages({
			"https://fdc.example/terms": () =>
				htmlResponse("<main><p>Public domain data.</p></main>"),
			"https://colacloud.example/terms": () => htmlResponse("Forbidden", 403),
		});
		const { repository, finishedRuns, completions } = createRepository();

		const result = await runCatalogMonitor(repository, "cron", {});

		expect(result.status).toBe("completed");
		expect(completions).toEqual([
			{
				documentId: claims[0].document_id,
				observation: expect.objectContaining({
					finalUrl: "https://fdc.example/terms",
					normalizedText: "Public domain data.",
				}),
				errorCode: undefined,
			},
			{
				documentId: claims[1].document_id,
				observation: null,
				errorCode: "access_denied",
			},
		]);
		expect(finishedRuns).toHaveLength(1);
		expect(finishedRuns[0]).toMatchObject({
			sourceDocumentsChecked: 1,
			sourceDocumentsChanged: 1,
			sourceDocumentsFailed: 1,
			errors: [
				{ scope: "source-document:cola-cloud:terms", code: "access_denied" },
			],
		});
	});

	it("finishes the run when document claims are unavailable", async () => {
		const { repository, finishedRuns, completions } = createRepository({
			claimFails: true,
		});

		const result = await runCatalogMonitor(repository, "cron", {});

		expect(result.status).toBe("completed");
		expect(completions).toEqual([]);
		expect(finishedRuns[0]).toMatchObject({
			sourceDocumentsChecked: 0,
			sourceDocumentsFailed: 0,
			errors: [{ scope: "source-documents", code: "unexpected_error" }],
		});
	});
});
