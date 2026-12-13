import type { SourcePolicyDocumentObservation } from "./types.ts";

// Watched documents are terms, licenses, standards and format definitions. The largest
// reviewed page is about 260 KB, so 2 MiB bounds a runaway response without truncating
// a real document.
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

const SUPPORTED_CONTENT_TYPES = new Set([
	"text/html",
	"application/xhtml+xml",
	"text/plain",
	"text/markdown",
	"text/yaml",
	"text/x-yaml",
	"application/yaml",
	"application/x-yaml",
	"application/json",
]);

type SourcePolicyDocumentErrorCode =
	| "access_denied"
	| "not_found"
	| "rate_limited"
	| "provider_unavailable"
	| "request_timed_out"
	| "redirect_not_allowed"
	| "unsupported_content"
	| "response_too_large"
	| "empty_document"
	| "invalid_response";

export class SourcePolicyDocumentError extends Error {
	constructor(
		message: string,
		public readonly code: SourcePolicyDocumentErrorCode,
	) {
		super(message);
		this.name = "SourcePolicyDocumentError";
	}
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	apos: "'",
	copy: "©",
	gt: ">",
	hellip: "…",
	laquo: "«",
	ldquo: "“",
	lsquo: "‘",
	lt: "<",
	mdash: "—",
	nbsp: " ",
	ndash: "–",
	quot: '"',
	raquo: "»",
	rdquo: "”",
	reg: "®",
	rsquo: "’",
	trade: "™",
};

const decodeEntities = (text: string) =>
	text.replace(
		/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi,
		(match, entity: string) => {
			if (entity.startsWith("#")) {
				const codePoint = /^#x/i.test(entity)
					? Number.parseInt(entity.slice(2), 16)
					: Number.parseInt(entity.slice(1), 10);
				const isScalarValue =
					Number.isSafeInteger(codePoint) &&
					codePoint > 0 &&
					codePoint <= 0x10ffff &&
					(codePoint < 0xd800 || codePoint > 0xdfff);
				return isScalarValue ? String.fromCodePoint(codePoint) : match;
			}
			return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
		},
	);

// Sidebars, menus, page chrome and embedded code change without changing the document,
// so they are removed before hashing. Source line breaks are insignificant in HTML;
// block boundaries become the only line breaks, so a stored version reads line by line.
const REMOVED_ELEMENTS =
	/<(script|style|noscript|template|svg|iframe|nav|header|footer|aside|form|button)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const BLOCK_BOUNDARIES =
	/<\/?(?:address|article|blockquote|br|caption|dd|div|dl|dt|figcaption|figure|h[1-6]|hr|li|main|ol|p|pre|section|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>/gi;

const selectPrimaryHtml = (html: string) => {
	const mains = html.match(/<main\b[\s\S]*?<\/main\s*>/gi);
	if (mains?.length) return mains.join(" ");
	return html.match(/<body\b[\s\S]*<\/body\s*>/i)?.[0] ?? html;
};

const normalizeHtml = (html: string) =>
	decodeEntities(
		selectPrimaryHtml(html.replace(/<!--[\s\S]*?-->/g, " "))
			.replace(/\s+/g, " ")
			.replace(REMOVED_ELEMENTS, " ")
			.replace(BLOCK_BOUNDARIES, "\n")
			.replace(/<[^>]*>/g, " "),
	)
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim())
		.filter(Boolean)
		.join("\n");

// Indentation can carry meaning in a format definition, so plain text keeps it and only
// line endings, trailing spaces and blank lines are normalized.
const normalizePlainText = (text: string) =>
	text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) => line.replace(/\s+$/, ""))
		.filter(Boolean)
		.join("\n");

const normalizeSourcePolicyDocument = (body: string, contentType: string) =>
	contentType === "text/html" || contentType === "application/xhtml+xml"
		? normalizeHtml(body)
		: normalizePlainText(body);

const hashText = async (text: string) => {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(text),
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
};

const isRequestTimeout = (error: unknown) =>
	error instanceof Error &&
	(error.name === "TimeoutError" || /timed?\s*out/i.test(error.message));

const statusErrorCode = (status: number): SourcePolicyDocumentErrorCode => {
	if (status === 401 || status === 403) return "access_denied";
	if (status === 404 || status === 410) return "not_found";
	if (status === 429) return "rate_limited";
	if (status >= 500) return "provider_unavailable";
	return "invalid_response";
};

const tooLarge = () =>
	new SourcePolicyDocumentError(
		"Source document is larger than the monitor accepts",
		"response_too_large",
	);

const readBoundedBody = async (response: Response) => {
	const declaredLength = Number(response.headers.get("content-length") ?? "");
	if (Number.isFinite(declaredLength) && declaredLength > MAX_DOCUMENT_BYTES) {
		await response.body?.cancel();
		throw tooLarge();
	}
	if (!response.body) return new Uint8Array();

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let byteLength = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		byteLength += value.byteLength;
		if (byteLength > MAX_DOCUMENT_BYTES) {
			await reader.cancel();
			throw tooLarge();
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(byteLength);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
};

const requestDocument = async (url: URL) => {
	try {
		return await fetch(url, {
			redirect: "manual",
			headers: {
				accept: "text/html, text/plain;q=0.9, */*;q=0.5",
				"user-agent": "blendCalc source policy monitor",
			},
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
	} catch (error) {
		throw new SourcePolicyDocumentError(
			"Source document request failed",
			isRequestTimeout(error) ? "request_timed_out" : "provider_unavailable",
		);
	}
};

// Follows at most three redirects, and only to HTTPS addresses on the watched host, so a
// moved page is still read while a redirect elsewhere is reported for review.
export const fetchSourcePolicyDocument = async (
	address: string,
): Promise<SourcePolicyDocumentObservation> => {
	const watchedUrl = new URL(address);
	let currentUrl = watchedUrl;
	for (let redirects = 0; ; redirects += 1) {
		const response = await requestDocument(currentUrl);
		if (response.status >= 300 && response.status < 400) {
			await response.body?.cancel();
			const location = response.headers.get("location");
			const nextUrl = location ? new URL(location, currentUrl) : null;
			if (
				!nextUrl ||
				redirects >= MAX_REDIRECTS ||
				nextUrl.protocol !== "https:" ||
				nextUrl.host !== watchedUrl.host
			) {
				throw new SourcePolicyDocumentError(
					"Source document redirected outside its watched host",
					"redirect_not_allowed",
				);
			}
			currentUrl = nextUrl;
			continue;
		}
		if (!response.ok) {
			await response.body?.cancel();
			throw new SourcePolicyDocumentError(
				`Source document request returned ${response.status}`,
				statusErrorCode(response.status),
			);
		}

		const contentType = (response.headers.get("content-type") ?? "")
			.split(";")[0]
			.trim()
			.toLowerCase();
		if (!SUPPORTED_CONTENT_TYPES.has(contentType)) {
			await response.body?.cancel();
			throw new SourcePolicyDocumentError(
				"Source document is not a supported text format",
				"unsupported_content",
			);
		}

		let bytes: Uint8Array;
		try {
			bytes = await readBoundedBody(response);
		} catch (error) {
			if (error instanceof SourcePolicyDocumentError) throw error;
			throw new SourcePolicyDocumentError(
				"Source document body could not be read",
				isRequestTimeout(error) ? "request_timed_out" : "provider_unavailable",
			);
		}
		const normalizedText = normalizeSourcePolicyDocument(
			new TextDecoder().decode(bytes),
			contentType,
		);
		if (!normalizedText) {
			throw new SourcePolicyDocumentError(
				"Source document has no readable text",
				"empty_document",
			);
		}
		return {
			httpStatus: response.status,
			finalUrl: currentUrl.href,
			contentType,
			byteLength: bytes.byteLength,
			contentSha256: await hashText(normalizedText),
			normalizedText,
		};
	}
};
