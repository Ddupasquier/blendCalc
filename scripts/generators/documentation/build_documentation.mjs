/**
 * Purpose: Generate and validate the public static documentation site.
 * Run: `npm run docs -- build [--base /blendCalc/]`
 * Writes only generated public documentation beneath dist/documentation.
 * Never reads environment values, private workspace content or application data.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import {
	documentationPages,
	documentationSections,
	publishedReferenceSections,
	repositoryOnlyReferenceSections,
	repositoryOnlyDocumentation,
} from "../../../config/documentation/navigation.mjs";
import {
	normalizeBase,
	renderMarkdown,
} from "../../lib/documentation/render_markdown.mjs";
import { renderSite } from "../../lib/documentation/render_site.mjs";

const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const documentationOutput = resolve(repositoryRoot, "dist/documentation");

export function buildDocumentation({
	base = "/",
	output = documentationOutput,
} = {}) {
	if (Number(process.versions.node.split(".")[0]) !== 24)
		throw new Error("Documentation commands require Node.js 24.");
	base = normalizeBase(base);
	output = resolve(output);
	const marker = ".blendcalc-documentation-output";
	if (
		existsSync(output) &&
		readdirSync(output).length &&
		(!existsSync(resolve(output, marker)) ||
			readFileSync(resolve(output, marker), "utf8") !==
				"Generated BlendCalc public documentation.\n")
	)
		throw new Error(
			"Refusing to replace a directory not owned by the documentation builder.",
		);
	const repositoryPaths = new Set(
		execFileSync(
			"git",
			["ls-files", "--cached", "--others", "--exclude-standard"],
			{ cwd: repositoryRoot, encoding: "utf8" },
		)
			.trim()
			.split("\n"),
	);
	const publicMarkdown = [...repositoryPaths].filter(
		(path) =>
			path.endsWith(".md") &&
			(path === "README.md" ||
				path === "scripts/README.md" ||
				/^docs\/(?:README\.md|development\/|user\/)/.test(path)),
	);
	const missing = publicMarkdown.filter(
		(source) =>
			!repositoryOnlyDocumentation.has(source) &&
			!documentationPages.some((page) => page.source === source),
	);
	if (missing.length)
		throw new Error(
			`Classify these sources as public or repository-only: ${missing.join(", ")}`,
		);
	if (
		new Set(documentationPages.map(({ route }) => route)).size !==
			documentationPages.length ||
		new Set(documentationPages.map(({ source }) => source)).size !==
			documentationPages.length
	)
		throw new Error("Duplicate documentation route or source.");
	const { version } = JSON.parse(
		readFileSync(resolve(repositoryRoot, "package.json"), "utf8"),
	);
	const sourceRevision = execFileSync("git", ["rev-parse", "HEAD"], {
		cwd: repositoryRoot,
		encoding: "utf8",
	}).trim();
	// A changed icon gets a new address, so browsers replace their cached favicon.
	const faviconVersion = createHash("sha256")
		.update(readFileSync(resolve(repositoryRoot, "src/lib/assets/favicon.svg")))
		.digest("hex")
		.slice(0, 8);
	/** @type {Map<string, Set<string>>} */
	const omittedFragments = new Map();
	const documents = documentationPages.map((page) => {
		if (
			!repositoryPaths.has(page.source) ||
			!publicMarkdown.includes(page.source)
		)
			throw new Error(`Not a public documentation source: ${page.source}`);
		const markdown = readFileSync(resolve(repositoryRoot, page.source), "utf8");
		const rendered = renderMarkdown(markdown, {
			page,
			pages: documentationPages,
			base,
			repositoryPaths,
		});
		const selectedSections = publishedReferenceSections.get(page.source);
		const privateSections =
			repositoryOnlyReferenceSections.get(page.source) ?? [];
		if (selectedSections || privateSections.length) {
			const projection = new JSDOM(`<article>${rendered.html}</article>`);
			const article = projection.window.document.querySelector("article");
			if (!article)
				throw new Error(`Missing reference content: ${page.source}`);
			for (const id of [...(selectedSections ?? []), ...privateSections])
				if (!projection.window.document.getElementById(id))
					throw new Error(
						`Review changed reference section: ${page.source}#${id}`,
					);
			let excludedDepth = 0;
			for (const element of [...article.children]) {
				const depth = /^H[1-6]$/.test(element.tagName)
					? Number(element.tagName[1])
					: 0;
				if (depth && excludedDepth && depth <= excludedDepth) excludedDepth = 0;
				if (
					(depth === 2 &&
						selectedSections &&
						!selectedSections.includes(element.id)) ||
					(depth && privateSections.includes(element.id))
				)
					excludedDepth = depth;
				if (excludedDepth) element.remove();
			}
			const retainedIds = new Set(
				[...article.querySelectorAll("[id]")].map((element) => element.id),
			);
			omittedFragments.set(
				page.source,
				new Set(
					rendered.headings
						.filter((heading) => !retainedIds.has(heading.id))
						.map((heading) => heading.id),
				),
			);
			rendered.headings = rendered.headings.filter((heading) =>
				retainedIds.has(heading.id),
			);
			rendered.html = article.innerHTML;
			projection.window.close();
		}
		const html = renderSite({
			page,
			pages: documentationPages,
			sections: documentationSections,
			version,
			base,
			faviconVersion,
			content: rendered.html,
			headings: rendered.headings,
		});
		const dom = new JSDOM(html);
		const document = dom.window.document;
		const ids = [...document.querySelectorAll("[id]")].map(
			(element) => element.id,
		);
		if (new Set(ids).size !== ids.length)
			throw new Error(
				`Duplicate heading or shell ID: ${page.source}: ${ids.filter((id, index) => ids.indexOf(id) !== index).join(", ")}`,
			);
		const links = [...document.querySelectorAll("a[href]")].map(
			(link) => link.getAttribute("href") ?? "",
		);
		const article = document.querySelector("article");
		if (!article) throw new Error(`Missing article: ${page.source}`);
		// One search entry per page and per section, so no result appears twice. A page's
		// own entry carries its description and introduction. The home page's directory is
		// navigation, so only its description is indexed.
		let entry = {
			title: page.title,
			section: page.section,
			url: `${base}${page.route}`,
			text: page.description,
			developer: page.developer,
		};
		/** @type {(typeof entry)[]} */
		const entries = [];
		// A navigation table only repeats its page's sections, so it is no result of its own.
		const addEntry = () => {
			if (entry.text.trim() && !/ navigation$/i.test(entry.title))
				entries.push(entry);
		};
		let parentSection = "";
		for (const element of page.route ? article.children : []) {
			if (/^H[23]$/.test(element.tagName)) {
				addEntry();
				const title = (element.textContent ?? "").replace(/#$/, "");
				if (element.tagName === "H2") parentSection = title;
				entry = {
					title,
					// A subsection names its parent, which tells repeated subsection titles apart.
					section: [
						element.tagName === "H3" ? parentSection : "",
						page.title,
						page.section,
					]
						.filter(Boolean)
						.join(" · "),
					url: `${base}${page.route}#${element.id}`,
					text: "",
					developer: page.developer,
				};
			} else if (!element.classList.contains("source-title"))
				// The source title only repeats the page's own title.
				entry.text += ` ${(element.textContent ?? "").replace(/\s+/g, " ")}`;
		}
		addEntry();
		dom.window.close();
		return { page, html, ids: new Set(ids), links, entries };
	});
	// Links to omitted operating sections still work, but open the repository source.
	for (const document of documents) {
		const dom = new JSDOM(document.html);
		for (const link of dom.window.document.querySelectorAll("a[href]")) {
			const href = link.getAttribute("href") ?? "";
			if (
				/^https:\/\/github\.com\/Ddupasquier\/blendCalc\/(?:blob|tree)\/main\//.test(
					href,
				)
			) {
				// Published sections never send readers to an internal guide; setup is the exception.
				const linkedSource = href
					.replace(/^.*?\/(?:blob|tree)\/main\//, "")
					.split(/[#?]/)[0];
				if (
					linkedSource !== "README.md" &&
					repositoryOnlyDocumentation.has(linkedSource)
				)
					throw new Error(
						`Published section links to a repository-only guide: ${document.page.source} → ${linkedSource}`,
					);
				const replacement = href.replace("/main/", `/${sourceRevision}/`);
				link.setAttribute("href", replacement);
				document.links = document.links.map((value) =>
					value === href ? replacement : value,
				);
				continue;
			}
			if (!href.startsWith(base) && !href.startsWith("#")) continue;
			const [route, fragment] = href.startsWith("#")
				? [document.page.route, href.slice(1)]
				: href.slice(base.length).split("#");
			const target = documentationPages.find(
				(page) => page.route === route.split("?")[0],
			);
			if (
				target &&
				fragment &&
				omittedFragments.get(target.source)?.has(decodeURIComponent(fragment))
			) {
				const replacement = `https://github.com/Ddupasquier/blendCalc/blob/${sourceRevision}/${target.source}#${fragment}`;
				link.setAttribute("href", replacement);
				document.links = document.links.map((value) =>
					value === href ? replacement : value,
				);
			}
		}
		for (const image of dom.window.document.querySelectorAll("img[src]")) {
			const source = image.getAttribute("src") ?? "";
			if (
				/^https:\/\/github\.com\/Ddupasquier\/blendCalc\/(?:blob|tree)\/main\//.test(
					source,
				)
			)
				image.setAttribute(
					"src",
					source.replace("/main/", `/${sourceRevision}/`),
				);
		}
		document.html = dom.serialize();
		dom.window.close();
	}
	const index = documents.flatMap((document) => document.entries);
	let checkedLinks = 0;
	for (const { page, links } of documents) {
		for (const href of links) {
			if (!href.startsWith(base) && !href.startsWith("#")) continue;
			if (href.startsWith(`${base}assets/`)) continue;
			const [route, fragment] = href.startsWith("#")
				? [page.route, href.slice(1)]
				: href.slice(base.length).split("#");
			const target = documents.find(
				(item) => item.page.route === route.split("?")[0],
			);
			if (
				!target ||
				(fragment && !target.ids.has(decodeURIComponent(fragment)))
			)
				throw new Error(`Broken generated link: ${page.source} → ${href}`);
			checkedLinks++;
		}
	}
	// Build a fresh generation so removed pages cannot linger in published artifacts.
	mkdirSync(dirname(output), { recursive: true });
	const generation = mkdtempSync(
		resolve(dirname(output), ".blendcalc-docs-build-"),
	);
	try {
		/** @param {string} path @param {string} content */
		const write = (path, content) => {
			const destination = resolve(generation, path);
			mkdirSync(dirname(destination), { recursive: true });
			writeFileSync(destination, content);
		};
		for (const { page, html } of documents) {
			write(`${page.route}index.html`, html);
			// Directory aliases work on Pages without pretending .md files have an HTML MIME type.
			write(`${page.source}/index.html`, html);
		}
		write("search-index.json", JSON.stringify(index));
		write(".nojekyll", "");
		// The not-found page is the home page under its own title and introduction, with
		// no menu entry marked as the page being read.
		const home = documents.find(({ page }) => page.route === "");
		if (!home) throw new Error("The documentation home page is missing.");
		const notFound = new JSDOM(home.html);
		for (const link of notFound.window.document.querySelectorAll(
			"[aria-current]",
		))
			link.removeAttribute("aria-current");
		const notFoundText = [
			["title", "Page not found · BlendCalc docs"],
			["#hero-title", "That page wandered off."],
			[".hero-description", "Use the menu or search to find your way back."],
		];
		for (const [selector, text] of notFoundText) {
			const element = notFound.window.document.querySelector(selector);
			if (!element) throw new Error(`Missing not-found content: ${selector}`);
			element.textContent = text;
		}
		write("404.html", notFound.serialize());
		notFound.window.close();
		const assets = [
			["config/documentation/site.css", "site.css"],
			["config/documentation/site.js", "site.js"],
			["config/documentation/theme.js", "theme.js"],
			["src/lib/assets/favicon.svg", "favicon.svg"],
			[
				"docs/assets/brand-kit/2-small-sizes/blendCalc-small-mark-on-light.svg",
				"blendCalc-small-mark-on-light.svg",
			],
			[
				"docs/assets/brand-kit/2-small-sizes/blendCalc-small-mark-on-dark.svg",
				"blendCalc-small-mark-on-dark.svg",
			],
			[
				"docs/assets/brand-kit/1-logo/tile/blendCalc-tile-green.svg",
				"blendCalc-tile-green.svg",
			],
			["static/api/v1/openapi.json", "openapi.json"],
			[
				"node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
				"dm-sans.woff2",
			],
			[
				"node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2",
				"plus-jakarta-sans.woff2",
			],
			[
				"node_modules/@fontsource-variable/dm-sans/LICENSE",
				"dm-sans-LICENSE.txt",
			],
			[
				"node_modules/@fontsource-variable/plus-jakarta-sans/LICENSE",
				"plus-jakarta-sans-LICENSE.txt",
			],
		];
		for (const [source, name] of assets) {
			if (!existsSync(resolve(repositoryRoot, source)))
				throw new Error(`Missing documentation asset: ${source}`);
			mkdirSync(resolve(generation, "assets"), { recursive: true });
			copyFileSync(
				resolve(repositoryRoot, source),
				resolve(generation, "assets", name),
			);
		}
		write(marker, "Generated BlendCalc public documentation.\n");
		const previous = `${generation}-previous`;
		const hadPrevious = existsSync(output);
		if (hadPrevious) renameSync(output, previous);
		try {
			renameSync(generation, output);
		} catch (error) {
			if (hadPrevious) renameSync(previous, output);
			throw error;
		}
		if (hadPrevious) rmSync(previous, { recursive: true });
		return {
			pages: documents.length,
			checkedLinks,
			searchEntries: index.length,
			version,
			base,
		};
	} finally {
		if (existsSync(generation)) rmSync(generation, { recursive: true });
	}
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const args = process.argv.slice(2);
	let base = "/";
	let output = documentationOutput;
	for (let index = 0; index < args.length; index += 2) {
		if (args[index] === "--base") base = normalizeBase(args[index + 1]);
		else if (
			args[index] === "--preview-port" &&
			/^\d+$/.test(args[index + 1] ?? "")
		)
			output = resolve(
				repositoryRoot,
				`dist/documentation-preview-${args[index + 1]}`,
			);
		else throw new Error("Usage: npm run docs -- build [--base /blendCalc/]");
	}
	console.log("Documentation build:", buildDocumentation({ base, output }));
}
