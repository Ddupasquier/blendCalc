import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { afterAll, describe, expect, it } from "vitest";
import {
	calculatorUrl,
	documentationPages,
	documentationSections,
	repositoryOnlyDocumentation,
	userGuide,
} from "../../config/documentation/navigation.mjs";
import { buildDocumentation } from "../../scripts/generators/documentation/build_documentation.mjs";
import {
	headingSlug,
	normalizeBase,
	renderMarkdown,
	rewriteLink,
} from "../../scripts/lib/documentation/render_markdown.mjs";

const temporaryOutput = mkdtempSync(join(tmpdir(), "blendcalc-docs-test-"));
afterAll(() => rmSync(temporaryOutput, { recursive: true }));
const repositoryPaths = new Set(documentationPages.map((page) => page.source));
const page = documentationPages.find(
	(item) => item.source === "docs/README.md",
)!;

describe("public static documentation", () => {
	it("offers one documentation command with safe help and invalid-command handling", () => {
		const command = "scripts/operations/documentation/run_documentation.mjs";
		expect(
			execFileSync(process.execPath, [command, "--help"], { encoding: "utf8" }),
		).toContain("[dev|build|test]");
		const invalid = spawnSync(process.execPath, [command, "publish"], {
			encoding: "utf8",
		});
		expect(invalid.status).toBe(2);
		expect(invalid.stderr).toContain("Usage: npm run docs");
	});
	it("puts user help first and clearly separates developer references", () => {
		expect(
			documentationSections.map(({ title, developer }) => [title, developer]),
		).toEqual([
			["Start here", false],
			["For developers", true],
		]);
		expect(documentationSections[0].pages.map(([source]) => source)).toEqual([
			"docs/README.md",
			userGuide.source,
		]);
	});
	it("leads with the calculator, names user tasks and collapses developer references", () => {
		buildDocumentation({ base: "/blendCalc/", output: temporaryOutput });
		const read = (route: string) =>
			new JSDOM(
				readFileSync(join(temporaryOutput, route, "index.html"), "utf8"),
			).window.document;
		const hrefs = (document: Document, selector: string) =>
			[...document.querySelectorAll(selector)].map((link) =>
				link.getAttribute("href"),
			);
		const developerRoutes = documentationPages
			.filter(({ developer }) => developer)
			.map(({ route }) => `/blendCalc/${route}`);
		const taskLinks = userGuide.tasks.map(([id]) => `/blendCalc/user/#${id}`);
		const firstRecipe = `/blendCalc/user/#${userGuide.firstTask[0]}`;

		const home = read("");
		expect(hrefs(home, ".hero-actions a")).toEqual([
			calculatorUrl,
			firstRecipe,
		]);
		expect(home.querySelector(".hero-actions")?.textContent).toMatch(
			/Open calculator[\s\S]*Make your first recipe/,
		);
		expect(home.querySelectorAll(".pathway")).toHaveLength(3);
		expect(hrefs(home, "article section li > a")).toEqual(taskLinks);
		// The one collapsed entry holds every developer reference and the setup link.
		const directory = home.querySelectorAll("article details");
		expect(directory).toHaveLength(1);
		expect(directory[0].hasAttribute("open")).toBe(false);
		expect(hrefs(home, "article details li > a")).toEqual(developerRoutes);
		expect(hrefs(home, "article details p > a")).toEqual([
			expect.stringMatching(
				/^https:\/\/github\.com\/Ddupasquier\/blendCalc\/blob\/[a-f0-9]{40}\/README\.md#start-developing$/,
			),
		]);
		expect(home.querySelector("article pre")).toBeNull();
		expect(home.body.textContent).not.toContain("npm ci");
		for (const anchor of [
			"guides",
			"blendcalc-documentation",
			"for-developers",
			"developer-setup-title",
		])
			expect(home.getElementById(anchor), anchor).not.toBeNull();

		// Both menus list the calculator, the guide's tasks and one developer entry.
		for (const menu of ["aside nav", "dialog nav"]) {
			expect(hrefs(home, `${menu} section a`)).toEqual([
				calculatorUrl,
				"/blendCalc/",
				"/blendCalc/user/",
				firstRecipe,
				...taskLinks,
			]);
			expect(hrefs(home, `${menu} details a`)).toEqual(developerRoutes);
			expect(home.querySelectorAll(`${menu} details`)).toHaveLength(1);
		}
		const guide = read("user/");
		const architecture = read("development/data-architecture/");
		expect(guide.querySelector("aside nav details[open]")).toBeNull();
		expect(
			architecture.querySelector("aside nav details[open]"),
		).not.toBeNull();

		// The user guide ends at the calculator; developer pages keep their own order.
		expect(hrefs(guide, ".page-pagination a")).toEqual([
			"/blendCalc/",
			calculatorUrl,
		]);
		expect(hrefs(architecture, ".page-pagination a")).toEqual([
			developerRoutes[1],
		]);
		expect(
			hrefs(
				read(documentationPages[documentationPages.length - 1].route),
				".page-pagination a",
			),
		).toEqual([developerRoutes[developerRoutes.length - 2]]);

		const notFound = new JSDOM(
			readFileSync(join(temporaryOutput, "404.html"), "utf8"),
		).window.document;
		expect(notFound.title).toBe("Page not found · BlendCalc docs");
		expect(notFound.querySelector("[aria-current]")).toBeNull();
		expect(notFound.querySelector("h1")?.textContent).toBe(
			"That page wandered off.",
		);
		expect(notFound.querySelector(".hero-description")?.textContent).toBe(
			"Use the menu or search to find your way back.",
		);
	}, 30_000);
	it("indexes each page and section once, with user help apart from developer references", () => {
		buildDocumentation({ base: "/blendCalc/", output: temporaryOutput });
		const index: {
			title: string;
			section: string;
			url: string;
			text: string;
			developer: boolean;
		}[] = JSON.parse(
			readFileSync(join(temporaryOutput, "search-index.json"), "utf8"),
		);
		expect(new Set(index.map(({ url }) => url)).size).toBe(index.length);
		expect(index.filter(({ title }) => / navigation$/i.test(title))).toEqual(
			[],
		);
		expect(index.filter(({ url }) => url === "/blendCalc/")).toEqual([
			expect.objectContaining({ text: documentationPages[0].description }),
		]);
		for (const entry of index) {
			const route = entry.url.slice("/blendCalc/".length).split("#")[0];
			expect(entry.developer, entry.url).toBe(
				documentationPages.find((page) => page.route === route)?.developer,
			);
		}
		// Every search the dialog suggests finds user help.
		const placeholder =
			new JSDOM(
				readFileSync(join(temporaryOutput, "index.html"), "utf8"),
			).window.document
				.querySelector("#docs-search")
				?.getAttribute("placeholder") ?? "";
		const suggestions = [...placeholder.matchAll(/“([^”]+)”/g)].map(
			([, phrase]) => phrase,
		);
		expect(suggestions).not.toHaveLength(0);
		for (const suggestion of suggestions)
			expect(
				index.some(
					(entry) =>
						!entry.developer &&
						suggestion
							.split(" ")
							.every((word) =>
								`${entry.title} ${entry.text}`.toLowerCase().includes(word),
							),
				),
				suggestion,
			).toBe(true);
	}, 30_000);
	it("shows the logo as the name's first letter and a versioned favicon, from unchanged brand-kit files", () => {
		buildDocumentation({ base: "/blendCalc/", output: temporaryOutput });
		const home = new JSDOM(
			readFileSync(join(temporaryOutput, "index.html"), "utf8"),
		).window.document;
		const faviconDigest = createHash("sha256")
			.update(readFileSync("src/lib/assets/favicon.svg"))
			.digest("hex");
		// A changed icon gets a new address, so browsers replace their cached favicon.
		expect(home.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe(
			`/blendCalc/assets/favicon.svg?v=${faviconDigest.slice(0, 8)}`,
		);
		const brand = home.querySelector(".site-header .brand");
		// The logo stands in for the "b", so the full word never sits beside it.
		expect(brand?.querySelector(".brand-name")?.textContent).toBe("lendCalc");
		expect(
			[...(brand?.querySelectorAll("img.brand-mark") ?? [])].map((image) =>
				image.getAttribute("src"),
			),
		).toEqual([
			"/blendCalc/assets/blendCalc-small-mark-on-light.svg",
			"/blendCalc/assets/blendCalc-small-mark-on-dark.svg",
		]);
		expect(home.querySelector(".logo-tile img")?.getAttribute("src")).toBe(
			"/blendCalc/assets/blendCalc-tile-green.svg",
		);
		for (const [name, kitFile] of [
			[
				"blendCalc-small-mark-on-light.svg",
				"2-small-sizes/blendCalc-small-mark-on-light.svg",
			],
			[
				"blendCalc-small-mark-on-dark.svg",
				"2-small-sizes/blendCalc-small-mark-on-dark.svg",
			],
			["blendCalc-tile-green.svg", "1-logo/tile/blendCalc-tile-green.svg"],
		])
			expect(readFileSync(join(temporaryOutput, "assets", name))).toEqual(
				readFileSync(join("docs/assets/brand-kit", kitFile)),
			);
	}, 30_000);
	it("builds every page, local link, source alias and section index beneath a Pages base", () => {
		const result = buildDocumentation({
			base: "/blendCalc/",
			output: temporaryOutput,
		});
		expect(result.pages).toBe(documentationPages.length);
		expect(result.checkedLinks).toBeGreaterThan(500);
		for (const document of documentationPages) {
			const output = readFileSync(
				join(temporaryOutput, document.route, "index.html"),
				"utf8",
			);
			expect(output).toContain('href="/blendCalc/assets/site.css"');
			// Fonts load with the page, so a section link lands on its heading.
			for (const font of ["dm-sans", "plus-jakarta-sans"])
				expect(output).toMatch(
					new RegExp(
						`<link\\s+rel="preload"\\s+href="/blendCalc/assets/${font}\\.woff2"\\s+as="font"\\s+type="font/woff2"\\s+crossorigin`,
					),
				);
			expect(output).toMatch(
				/href="https:\/\/github\.com\/Ddupasquier\/blendCalc\/blob\/[a-f0-9]{40}\/docs\//,
			);
			expect(
				readFileSync(
					join(temporaryOutput, document.source, "index.html"),
					"utf8",
				),
			).toBe(output);
		}
		const index = JSON.parse(
			readFileSync(join(temporaryOutput, "search-index.json"), "utf8"),
		);
		expect(JSON.stringify(index)).not.toMatch(
			/DEV-\d+|QA-\d+|QA Moderation Fixtures|manage_blendCalcAPI_publication\.mjs|seed_catalog_submission\.mjs/,
		);
		const catalog = readFileSync(
			join(temporaryOutput, "development/shared-product-catalog/index.html"),
			"utf8",
		);
		expect(catalog).not.toContain('id="qa-moderation-fixtures"');
		const api = readFileSync(
			join(temporaryOutput, "development/blendCalcAPI/index.html"),
			"utf8",
		);
		expect(api).not.toContain('id="inspect-the-published-catalog-in-supabase"');
		expect(api).toContain('id="blendcalcapi-v1-status"');
		expect(
			index.some((entry: { url: string }) => entry.url.includes("#")),
		).toBe(true);
		expect(
			index.every((entry: { url: string }) =>
				entry.url.startsWith("/blendCalc/"),
			),
		).toBe(true);
		expect(readdirSync(temporaryOutput)).not.toContain("notes");
		for (const source of repositoryOnlyDocumentation)
			expect(existsSync(join(temporaryOutput, source))).toBe(false);
		expect(readdirSync(join(temporaryOutput, "docs"))).not.toContain(
			"workspace",
		);
		const generatedFiles = readdirSync(temporaryOutput, {
			recursive: true,
			encoding: "utf8",
		}).filter((file) => file.endsWith(".html") || file.endsWith(".json"));
		for (const file of generatedFiles) {
			const output = readFileSync(join(temporaryOutput, file), "utf8");
			expect(output, file).not.toContain(".local-data/blendCalc/runbooks");
			for (const [, target] of output.matchAll(
				/github\.com\/Ddupasquier\/blendCalc\/blob\/[^/"]+\/([^"#?]+)/g,
			)) {
				if (target === "README.md") continue;
				expect(
					repositoryOnlyDocumentation.has(target),
					`${file} → ${target}`,
				).toBe(false);
			}
		}
	}, 30_000);
	it("keeps operating procedures out of the tracked guides", () => {
		const procedures: [string, RegExp][] = [
			[
				"docs/development/hosted-security.md",
				/network-restrictions update|moderate_user\.mjs|--backup-dir|create_protected_hosted_backup/,
			],
			[
				"docs/development/moderation.md",
				/moderate_user\.mjs|Authentication → Hooks|Vercel Firewall/,
			],
			[
				"docs/development/environment.md",
				/add-generic-password|--confirm-project/,
			],
		];
		for (const [source, procedure] of procedures) {
			const guide = readFileSync(source, "utf8");
			expect(guide, source).not.toMatch(procedure);
			expect(guide, source).toContain("#private-runbooks");
		}
	});

	it("retains GitHub-compatible heading fragments and duplicate suffixes", () => {
		expect(headingSlug("Accounts & OAuth — 24")).toBe("accounts--oauth--24");
		const result = renderMarkdown(
			'# Example\n\n## A *useful* `heading`\n\n## A useful heading\n\n<a id="stable-alias"></a>',
			{ page, pages: documentationPages, base: "/", repositoryPaths },
		);
		expect(result.headings.map((item: { id: string }) => item.id)).toEqual([
			"example",
			"a-useful-heading",
			"a-useful-heading-1",
		]);
		expect(result.html).toContain('id="stable-alias"');
	});

	it("replaces only marked build output and retires stale generated pages", () => {
		writeFileSync(
			join(temporaryOutput, "stale-generated.html"),
			"old generated page",
		);
		buildDocumentation({ output: temporaryOutput });
		expect(existsSync(join(temporaryOutput, "stale-generated.html"))).toBe(
			false,
		);
		const unowned = mkdtempSync(join(tmpdir(), "blendcalc-docs-unowned-"));
		try {
			writeFileSync(join(unowned, "keep.txt"), "do not replace");
			expect(() => buildDocumentation({ output: unowned })).toThrow(
				/not owned/,
			);
			expect(readFileSync(join(unowned, "keep.txt"), "utf8")).toBe(
				"do not replace",
			);
		} finally {
			rmSync(unowned, { recursive: true });
		}
	});

	it("publishes only generated docs from the explicitly selected branch", () => {
		const workflow = readFileSync(
			".github/workflows/documentation.yml",
			"utf8",
		);
		expect(workflow).toContain("path: dist/documentation");
		expect(workflow).toContain("needs: build");
		expect(workflow).toContain("vars.DOCS_PUBLISH_BRANCH || 'main'");
		expect(workflow).toContain("github.event_name != 'pull_request'");
		expect(workflow).toContain("npm ci --ignore-scripts");
		expect(workflow).toContain("pages: write");
		expect(workflow).not.toMatch(/supabase|vercel|secrets\./i);
	});

	it("rewrites Markdown and directory links without changing source fragments", () => {
		expect(
			rewriteLink(
				"user/README.md#ingredients",
				page.source,
				documentationPages,
				"/blendCalc/",
				repositoryPaths,
			),
		).toBe("/blendCalc/user/#ingredients");
		expect(
			rewriteLink(
				"user/",
				page.source,
				documentationPages,
				"/",
				repositoryPaths,
			),
		).toBe("/user/");
		expect(
			rewriteLink(
				"#existing",
				page.source,
				documentationPages,
				"/",
				repositoryPaths,
			),
		).toBe("#existing");
	});

	it("rejects unsupported URL schemes, unpublished files and unsafe bases", () => {
		for (const href of [
			"javascript:alert(1)",
			"//example.test",
			"workspace/context/working-context.md",
			"missing.md",
		])
			expect(() =>
				rewriteLink(
					href,
					page.source,
					documentationPages,
					"/",
					repositoryPaths,
				),
			).toThrow();
		for (const base of ["https://example.test/", "//", "/blendCalc", "/../../"])
			expect(() => normalizeBase(base)).toThrow();
	});

	it("escapes code, preserves callout content and refuses executable HTML", () => {
		const options = {
			page,
			pages: documentationPages,
			base: "/",
			repositoryPaths,
		};
		const rendered = renderMarkdown(
			"```html\n<script>alert('test')</script>\n```\n\n> [!WARNING]\n> Read this first.",
			options,
		);
		expect(rendered.html).toContain("&lt;script&gt;");
		expect(rendered.html).toContain("callout--warning");
		expect(rendered.html).toContain("Read this first.");
		expect(() =>
			renderMarkdown('<img src="x" onerror="alert(1)">', options),
		).toThrow();
		expect(() =>
			renderMarkdown("<script>alert(1)</script>", options),
		).toThrow();
	});
});
