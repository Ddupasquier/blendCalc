import { describe, expect, it, vi } from "vitest";
import {
	compareProviderSnapshots,
	hashJson,
	normalizeOpenFoodFactsSnapshot,
	normalizeUsdaSnapshot,
} from "../../supabase/functions/catalog-monitor/providerProducts.ts";
import {
	buildProbableSafetyAlertMatches,
	fetchFsisAlertPage,
	fetchOpenFdaAlertPage,
	normalizeFdaRecallAnnouncement,
	normalizeFsisAlert,
	normalizeOpenFdaAlert,
	SafetyAlertRequestError,
} from "../../supabase/functions/catalog-monitor/officialSafetyAlerts.ts";

describe("catalog provider change monitoring", () => {
	it("normalizes Open Food Facts fields without inventing missing values", () => {
		const snapshot = normalizeOpenFoodFactsSnapshot({
			product: {
				code: "00850000487260",
				product_name: "Sample Sauce",
				brands: "Example Foods",
				serving_size: "2 tbsp (30 g)",
				ingredients_text_en: "Tomatoes, salt",
				allergens_tags: ["en:milk"],
				traces_tags: ["en:soy"],
				nutriments: { fat_100g: 0, proteins_100g: 2 },
				rev: 4,
				last_updated_t: 1_787_000_000,
			},
		});

		expect(snapshot).toMatchObject({
			productName: "Sample Sauce",
			brandOwner: "Example Foods",
			allergens: ["en:milk"],
			traces: ["en:soy"],
			sourceMetadata: { barcode: "00850000487260", revision: 4 },
		});
		expect(snapshot.nutrition).toContainEqual({ key: "fat_100g", value: 0 });
		expect(snapshot.alcoholByVolume).toBeNull();
	});

	it("keeps the unit the serving label prints for the serving quantity", () => {
		const serving = (
			serving_size: string,
			serving_quantity: number,
			serving_quantity_unit: string,
		) =>
			normalizeOpenFoodFactsSnapshot({
				product: { serving_size, serving_quantity, serving_quantity_unit },
			}).serving;

		expect(serving("1.5 cups (85 g)", 85, "ml")).toEqual({
			label: "1.5 cups (85 g)",
			quantity: 85,
			unit: "g",
		});
		expect(serving("2 tbsp (30 ml)", 30, "g")).toMatchObject({ unit: "ml" });
		expect(serving("28.3495g", 28.3495, "g")).toMatchObject({ unit: "g" });
		// A label that names no amount, or another amount, leaves the unit alone.
		expect(serving("1 cup", 240, "ml")).toMatchObject({ unit: "ml" });
		expect(serving("1 bar (1.4 oz)", 40, "g")).toMatchObject({ unit: "g" });
		expect(serving("1 pouch (90 g)", 3, "ml")).toMatchObject({ unit: "ml" });
	});

	it("does not report the serving-unit correction as a provider change", () => {
		const stored = normalizeOpenFoodFactsSnapshot({
			product: {
				serving_size: "1.5 cups (85 g)",
				serving_quantity: 85,
				serving_quantity_unit: "ml",
			},
		});
		// A snapshot recorded before the correction still holds millilitres.
		const previous = {
			...stored,
			serving: { label: "1.5 cups (85 g)", quantity: 85, unit: "ml" },
		};

		expect(compareProviderSnapshots(previous, stored)).toEqual([]);
		expect(
			compareProviderSnapshots(previous, {
				...stored,
				serving: { label: "1 cup (57 g)", quantity: 57, unit: "ml" },
			}),
		).toEqual([
			expect.objectContaining({
				field: "serving",
				previousValue: { label: "1.5 cups (85 g)", quantity: 85, unit: "g" },
				observedValue: { label: "1 cup (57 g)", quantity: 57, unit: "g" },
			}),
		]);
	});

	it("normalizes USDA data and reports only actual material differences", async () => {
		const previous = normalizeUsdaSnapshot({
			fdcId: 123,
			description: "Sample Food",
			brandOwner: "Example Foods",
			servingSize: 30,
			servingSizeUnit: "g",
			foodNutrients: [
				{
					amount: 2,
					nutrient: { id: 1003, name: "Protein", number: "203", unitName: "G" },
				},
			],
		});
		const observed = structuredClone(previous);
		observed.nutrition = [
			{
				id: 1003,
				name: "Protein",
				number: "203",
				unit: "G",
				amount: 3,
			},
		];

		expect(compareProviderSnapshots(previous, observed)).toEqual([
			{
				field: "nutrition",
				label: "Nutrition",
				severity: "high",
				previousValue: previous.nutrition,
				observedValue: observed.nutrition,
			},
		]);
		expect(await hashJson(previous)).toHaveLength(64);
		expect(await hashJson(previous)).not.toBe(await hashJson(observed));
	});
});

describe("official food safety alert normalization and matching", () => {
	const candidates = [
		{
			id: "7df1dc93-a498-4ce2-9df8-83fe2464c93d",
			barcode: "00011110129505",
			product_name: "Creamy Peanut Butter",
			brand_owner: "Example Pantry",
			food: { packageQuantity: { label: "16 oz" } },
		},
	];

	it("extracts exact identifiers while retaining strong variant review candidates", () => {
		const alert = normalizeOpenFdaAlert({
			recall_number: "F-0001-2026",
			status: "Ongoing",
			classification: "Class I",
			product_description: "Example Pantry Creamy Peanut Butter",
			product_quantity: "16 oz jars",
			code_info: "Lot PB-123",
			report_date: "20260814",
			openfda: {
				brand_name: ["Example Pantry"],
				upc: ["00011110129505"],
			},
		});

		expect(alert).not.toBeNull();
		expect(alert?.identifiers).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					type: "upc",
					normalizedValue: "00011110129505",
				}),
				expect.objectContaining({
					type: "lot_code",
					normalizedValue: "PB-123",
				}),
			]),
		);
		expect(alert?.isActive).toBe(true);
		expect(buildProbableSafetyAlertMatches(alert!, candidates)).toEqual([
			expect.objectContaining({
				sharedProductId: candidates[0].id,
				evidence: expect.objectContaining({
					matchBasis: "brand_product_package",
					requiresModeratorReview: true,
				}),
			}),
		]);
	});

	it("queues strong brand, product, and package agreement for review", () => {
		const alert = normalizeOpenFdaAlert({
			recall_number: "F-0002-2026",
			status: "Ongoing",
			product_description: "Example Pantry Creamy Peanut Butter 16 oz jar",
			product_quantity: "16 oz jar",
			report_date: "20260814",
			openfda: { brand_name: ["Example Pantry"] },
		});

		expect(buildProbableSafetyAlertMatches(alert!, candidates)).toEqual([
			expect.objectContaining({
				sharedProductId: candidates[0].id,
				evidence: expect.objectContaining({
					matchBasis: "brand_product_package",
					requiresModeratorReview: true,
				}),
			}),
		]);
	});

	it("rejects weak title-only similarity and package disagreements", () => {
		const weakAlert = normalizeOpenFdaAlert({
			recall_number: "F-0003-2026",
			status: "Ongoing",
			product_description: "Peanut Butter",
			report_date: "20260814",
		});
		const wrongPackageAlert = normalizeOpenFdaAlert({
			recall_number: "F-0004-2026",
			status: "Ongoing",
			product_description: "Example Pantry Creamy Peanut Butter",
			product_quantity: "32 oz jar",
			report_date: "20260814",
			openfda: { brand_name: ["Example Pantry"] },
		});

		expect(buildProbableSafetyAlertMatches(weakAlert!, candidates)).toEqual([]);
		expect(
			buildProbableSafetyAlertMatches(wrongPackageAlert!, candidates),
		).toEqual([]);
	});

	describe("labeled barcodes in openFDA enforcement records", () => {
		const barcodesIn = (productDescription: string, codeInformation?: string) =>
			normalizeOpenFdaAlert({
				recall_number: "F-0100-2027",
				status: "Ongoing",
				product_description: productDescription,
				...(codeInformation ? { code_info: codeInformation } : {}),
				report_date: "20261220",
			})
				?.identifiers.filter(({ type }) => type === "upc" || type === "gtin")
				.map(({ normalizedValue }) => normalizedValue);

		// Wording modeled on active openFDA recalls in production on December 27, 2026,
		// when 715 of 1,358 named a barcode that was never stored.
		it.each([
			[
				"spaced groups",
				"Homestyle chicken salad, 12 oz. UPC 7 22515 91732 0 Ukrop's Homestyle Foods, LLC Richmond, VA 23230",
				["00722515917320"],
			],
			[
				"hyphenated groups",
				"Juice, 64 fl oz. UPC: 6-82082-11215-6",
				["00682082112156"],
			],
			[
				"spaces and hyphens",
				"1 gallon jugs, 4 per shipping case. UPC 8 50043-70646 5.",
				["00850043706465"],
			],
			[
				"a hyphen inside the number",
				"Rice crackers UPC 80868-1931404, LOT NUMBER I24BI-01A",
				["00808681931404"],
			],
			[
				"a codes label",
				"Granola bars, UPC Codes: 015747199269",
				["00015747199269"],
			],
			[
				"a size in parentheses",
				"Rice, UPC (50oz): 747599662010",
				["00747599662010"],
			],
			[
				"a case count after the barcode",
				"Chips UPC 028989101105 6 bags per case",
				["00028989101105"],
			],
			[
				"a list",
				"Variety pack, UPCs 0 12345 67890 5, 012345678912 and 0-12345-67892-9",
				["00012345678905", "00012345678912", "00012345678929"],
			],
			[
				"a malformed entry earlier in the list",
				"Chocolate cake, UPC 0001111019708, 0001111019721, 0001111006325 Use By 03/17/22",
				["00001111006325", "00001111019721"],
			],
			[
				"an item number before the barcode",
				"Ice cream, Item UPC: 80358162,323900040151 Case UPC: 10323900043074",
				["00323900040151", "10323900043074"],
			],
			[
				"a quotation mark before the barcode",
				'Salad kit, UPC"7 13583 05 102 3" Product is labeled with a 17 day shelf life',
				["00713583051023"],
			],
		])(
			"stores a barcode in the product description with %s",
			(_, description, expected) => {
				expect(barcodesIn(description)).toEqual(expected);
			},
		);

		it.each([
			["eleven digits", "Snack mix, UPC 79056992863"],
			["eleven digits after a codes label", "Granola, UPC Codes:68061710001"],
			["a code FDA printed with a digit missing", "Bread, UPC 0 72250 0081 0"],
			["letters", "Popcorn, UPC MGF9810 & MGF23054"],
			["too few digits", "Cookies, UPC 53126 Contains: Milk"],
			["an invalid check digit", "Lettuce, UPC: 681131532999"],
			["no barcode", "Peanuts, 11oz clear plastic container. UPC: None Item 4"],
			["an unlabeled number", "Bread loaf, item 012345678905"],
			["a phone number", "Call 1-800-555-1234 with barcode questions"],
			["sixteen digits", "Gum, UPC 0123456789012345"],
			// 1012345678905 fails its check digit; the valid 012345678905 inside it is
			// not a barcode FDA printed.
			["the middle of a misprinted code", "Bread, UPC 1 012345 678905"],
		])("stores nothing for %s", (_, description) => {
			expect(barcodesIn(description)).toEqual([]);
		});

		it("reads lots and dates only from the code information", () => {
			const alert = normalizeOpenFdaAlert({
				recall_number: "F-0101-2027",
				status: "Ongoing",
				product_description: "Peanut butter, Lot 4471, UPC 0 11110 12950 5",
				code_info: "Lot PB-123",
				report_date: "20261220",
			});

			expect(alert?.identifiers).toEqual([
				expect.objectContaining({
					type: "lot_code",
					normalizedValue: "PB-123",
				}),
				expect.objectContaining({
					type: "upc",
					normalizedValue: "00011110129505",
					sourceText: "0 11110 12950 5",
				}),
			]);
		});
	});

	it("normalizes the current FSIS dataset fields without inventing identifiers", () => {
		const alert = normalizeFsisAlert({
			field_title:
				"Example Kitchen Recalls Ready-To-Eat Chicken Salad Products",
			field_recall_number_export: "023-2026",
			field_recall_url:
				"http://www.fsis.usda.gov/recalls-alerts/example-kitchen-recall",
			field_active_notice: "True",
			field_states: ["Nationwide"],
			field_product_items: [
				"12-oz. packages containing “Example Kitchen Chicken Salad” Lot CHK-44",
			],
			field_recall_classification: "Class I",
			field_recall_date: "2026-08-14",
			field_last_modified_date: "2026-08-15",
			field_recall_reason: ["Possible contamination"],
			field_recall_type: "Active Recall",
		});

		expect(alert).toMatchObject({
			externalAlertId: "023-2026",
			alertType: "recall",
			classification: "Class I",
			productDescription:
				"12-oz. packages containing “Example Kitchen Chicken Salad” Lot CHK-44",
			recallingOrganization: "Example Kitchen",
			distributionPattern: "Nationwide",
			sourceUrl:
				"https://www.fsis.usda.gov/recalls-alerts/example-kitchen-recall",
			sourceUpdatedAt: "2026-08-15T00:00:00.000Z",
			isActive: true,
		});
		expect(alert?.identifiers).toEqual([
			expect.objectContaining({ type: "lot_code", normalizedValue: "CHK-44" }),
		]);
		expect(alert?.brandNames).toEqual(
			expect.arrayContaining([
				"Example Kitchen",
				"Example Kitchen Chicken Salad",
			]),
		);
	});

	it("uses the protected relay and conditional cache validators for FSIS", async () => {
		const fetchMock = vi.fn(
			async (input: string | URL | Request, init?: RequestInit) => {
				const url = new URL(String(input));
				expect(url.searchParams.get("source")).toBe("fsis");
				const headers = new Headers(init?.headers);
				expect(headers.get("x-blendcalc-food-safety-relay-secret")).toBe(
					"proxy-secret",
				);
				expect(headers.get("authorization")).toBeNull();
				expect(headers.get("if-none-match")).toBe('"fsis-previous"');
				return new Response(null, {
					status: 304,
					headers: { etag: '"fsis-previous"' },
				});
			},
		);
		vi.stubGlobal("fetch", fetchMock);

		try {
			const page = await fetchFsisAlertPage(
				"2026-08-14T00:00:00.000Z",
				{
					fsisSweepComplete: true,
					fsisEtag: '"fsis-previous"',
				},
				100,
				{
					url: "https://blendcalc.example/api/internal/food-safety/fda-recall-source",
					secret: "proxy-secret",
				},
			);

			expect(page.alerts).toEqual([]);
			expect(page.nextCursor).toMatchObject({
				fsisSweepComplete: true,
				fsisEtag: '"fsis-previous"',
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});

	const FDA_RECALL_FEED_URL =
		"https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml";
	const recallPagePath = (slug: string) =>
		`/safety/recalls-market-withdrawals-safety-alerts/${slug}`;
	const feedItem = (slug: string, publishedDate = "2026-08-14") => ({
		sourceUrl: `https://www.fda.gov${recallPagePath(slug)}`,
		publishedAt: `${publishedDate}T16:00:00.000Z`,
		publishedDate,
	});
	// FDA's food safety recall RSS feed as FDA publishes it, with HTTP links.
	const recallFeed = (
		entries: Array<{ slug: string; pubDate: string; link?: string }>,
	) => `<?xml version="1.0" encoding="utf-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/" version="2.0" xml:base="http://www.fda.gov/">
	<channel>
		<title>FDA Food Safety Recalls RSS Feed</title>
		<link>http://www.fda.gov/</link>
		${entries
			.map(
				({ slug, pubDate, link }) => `<item>
			<title>Example Foods Recalls One Product</title>
			<link>${link ?? `http://www.fda.gov${recallPagePath(slug)}`}</link>
			<description>Example Foods is voluntarily recalling one product.</description>
			<pubDate>${pubDate}</pubDate>
			<dc:creator>FDA</dc:creator>
			<guid isPermaLink="true">${link ?? `http://www.fda.gov${recallPagePath(slug)}`}</guid>
		</item>`,
			)
			.join("\n")}
	</channel>
</rss>`;
	// A recall page laid out as FDA lays them out: the summary list, then the body.
	const recallPage = (
		summary: {
			publishDate?: string | null;
			productTypes?: string[];
			companyName?: string;
			brandNames?: string[];
			productDescriptions?: string[];
			reason?: string;
		} = {},
		bodyHtml = "",
	) => `<html><body><main>
<dl class="lcds-description-list--grid">
	<dt class="cell-1_1">Company Announcement Date:</dt>
	<dd class="cell-2_1"><time datetime="2026-08-14T21:00:00Z">August 14, 2026</time></dd>
	${
		summary.publishDate === null
			? ""
			: `<dt class="cell-1_2">FDA Publish Date:</dt>
	<dd class="cell-2_2"><time datetime="2026-08-14T04:00:00Z">${summary.publishDate ?? "August 14, 2026"}</time></dd>`
	}
	<dt class="cell-1_3">Product Type:</dt>
	<dd class="cell-2_3">${(summary.productTypes ?? ["Food &amp; Beverages", "Foodborne Illness"]).join("\n<br/>")}</dd>
	<dt class="cell-1_4">Reason for Announcement:</dt>
	<dd class="cell-2_4"><div class="field field--name-field-recall-reason-description field--label-above"><div class="field--label">Recall Reason Description</div><div class="field--item">${summary.reason ?? "Possible contamination"}</div></div></dd>
	<dt class="cell-1_5">Company Name:</dt>
	<dd class="cell-2_5">${summary.companyName ?? "Example Foods"}</dd>
	<dt class="cell-1_6">Brand Name:</dt>
	<dd class="cell-2_6"><div class="field field--name-field-brand-name field--label-inline"><div class="field--label">Brand Name(s)</div><div class="field--items">${(summary.brandNames ?? ["Example Foods"]).map((brand) => `<div class="field--item">${brand}</div>`).join("")}</div></div></dd>
	<dt class="cell-1_7">Product Description:</dt>
	<dd class="cell-2_7"><div class="field field--name-field-product-description field--label-above"><div class="field--label">Product Description</div><div class="field--items">${(summary.productDescriptions ?? ["Example food"]).map((description) => `<div class="field--item">${description}</div>`).join("")}</div></div></dd>
</dl>
<article>${bodyHtml}</article>
</main></body></html>`;

	it("ingests the current FDA Taylor Farms Cyclospora announcement without inventing UPCs", () => {
		const alert = normalizeFdaRecallAnnouncement(
			feedItem(
				"taylor-fresh-foods-recalls-iceberg-lettuce-central-mexico-because-possible-health-risk",
				"2026-07-18",
			),
			recallPage(
				{
					publishDate: "July 18, 2026",
					companyName: "Taylor Fresh Foods",
					brandNames: ["CV, JB, Mark and more"],
					productDescriptions: ["Iceberg lettuce"],
					reason: "Possible Cyclospora Contamination",
				},
				`
				<table>
					<tr><th>Brand</th><th>Description</th><th>Best if Used By</th></tr>
					<tr><td>MKTSD</td><td>Iceberg Salad 12 oz, 24 oz</td><td>7/18/2026 to 8/3/2026</td></tr>
				</table>
			`,
			),
		);

		expect(alert).toMatchObject({
			externalAlertId:
				"announcement:taylor-fresh-foods-recalls-iceberg-lettuce-central-mexico-because-possible-health-risk",
			productDescription: "Iceberg lettuce",
			reason: "Possible Cyclospora Contamination",
			recallingOrganization: "Taylor Fresh Foods",
			brandNames: ["CV", "JB", "Mark", "Taylor Fresh Foods"],
			reportDate: "2026-07-18",
			isActive: true,
		});
		expect(
			alert?.identifiers.filter(
				({ type }) => type === "upc" || type === "gtin",
			),
		).toEqual([]);
	});

	it("reads an announcement's facts from the summary on its recall page", () => {
		const item = {
			sourceUrl: `https://www.fda.gov${recallPagePath("example-farm-recalls-relish")}`,
			publishedAt: "2026-12-25T00:23:00.000Z",
			publishedDate: "2026-12-24",
		};
		const alert = normalizeFdaRecallAnnouncement(
			item,
			recallPage({
				publishDate: "December 24, 2026",
				companyName: "Example Farm",
				brandNames: ["Example Farm", "Example Pantry"],
				productDescriptions: ["Pear sauce", "Tomato relish"],
				reason: "Potential for Clostridium botulinum contamination",
			}),
		);

		expect(alert).toMatchObject({
			externalAlertId: "announcement:example-farm-recalls-relish",
			sourceUrl: item.sourceUrl,
			productDescription: "Pear sauce; Tomato relish",
			reason: "Potential for Clostridium botulinum contamination",
			recallingOrganization: "Example Farm",
			brandNames: ["Example Farm", "Example Pantry"],
			reportDate: "2026-12-24",
			recallInitiatedAt: "2026-12-24",
			sourceUpdatedAt: "2026-12-25T00:23:00.000Z",
			status: "active",
			isActive: true,
		});
		// Without FDA's publish date, the day the feed printed stands in.
		expect(
			normalizeFdaRecallAnnouncement(
				{ ...item, publishedDate: "2026-12-23" },
				recallPage({ publishDate: null }),
			)?.reportDate,
		).toBe("2026-12-23");
	});

	it("extracts exact UPCs and package evidence from current FDA recall tables", () => {
		const currentRecallTableFixtures = [
			{
				slug: "taylor-fresh-foods-recalls-products-made-jalapeno-peppers-because-possible-health-risk",
				summary: {
					companyName: "Taylor Fresh Foods",
					brandNames: ["Freshness Guaranteed", "Trader Joe's"],
					productDescriptions: ["Products made with jalapeño peppers"],
				},
				bodyHtml: `
					<table>
						<tr><th>Store(s)</th><th>Brand</th><th>Description</th><th>Best if Used By</th><th>UPC</th><th>Distributed to States</th></tr>
						<tr><td>Walmart</td><td>Freshness Guaranteed</td><td>Hot Pico De Gallo</td><td>8/08/2026 - 8/16/2026</td><td>681131276351</td><td>FL, IL</td></tr>
						<tr><td>Trader Joe's</td><td>Trader Joe's</td><td>Fiesta Style Salad Shrimp</td><td>8/07/2026 - 8/12/2026</td><td>000000818377</td><td>TX</td></tr>
						<tr><td>Control</td><td>Invalid</td><td>Invalid check digit</td><td>8/10/2026</td><td>681131276352</td><td>OR</td></tr>
					</table>
				`,
				expectedIdentifiers: ["00681131276351", "00000000818377"],
			},
			{
				slug: "frankies-organic-issues-allergy-alert-undeclared-milk-frankies-organic-plant-based-vegan-cheddar",
				summary: {
					companyName: "Frankie's Organic",
					brandNames: ["Frankie's Organic"],
					productDescriptions: ["Plant Based Vegan Cheddar Puffs"],
				},
				bodyHtml: `
					<table>
						<tr><th>Product Name</th><th>Best If Used By</th><th>UPC</th><th>Lot Code</th><th>Territory</th><th>Size</th></tr>
						<tr><td>Frankie's Organic Plant Based Vegan Cheddar Puffs</td><td>May 16,<br>2027</td><td>816929000089</td><td>05 16 2027</td><td>Washington</td><td>4 oz.</td></tr>
					</table>
				`,
				expectedIdentifiers: ["00816929000089", "05 16 2027"],
			},
			{
				slug: "kettle-cuisine-recalls-marketside-tomato-bisque-soup-kit-sold-exclusively-walmart-stores-because",
				summary: {
					companyName: "Kettle Cuisine",
					brandNames: ["Marketside"],
					productDescriptions: ["Tomato Bisque Soup Kit"],
				},
				bodyHtml: `
					<table>
						<tr><th>Brand</th><th>Product Description</th><th>Package Size</th><th>UPC</th><th>Best-by / use-by Date</th><th>Quantity Recalled</th></tr>
						<tr><td>Marketside</td><td>Tomato Bisque Soup Kit</td><td>14 oz</td><td>194346474004</td><td>8/22/26</td><td>3240 packs</td></tr>
					</table>
				`,
				expectedIdentifiers: ["00194346474004", "8/22/26"],
			},
		];

		for (const fixture of currentRecallTableFixtures) {
			const alert = normalizeFdaRecallAnnouncement(
				feedItem(fixture.slug),
				recallPage(fixture.summary, fixture.bodyHtml),
			);
			const normalizedIdentifiers =
				alert?.identifiers.map(({ normalizedValue }) => normalizedValue) ?? [];
			expect(normalizedIdentifiers).toEqual(
				expect.arrayContaining(fixture.expectedIdentifiers),
			);
			expect(normalizedIdentifiers).not.toContain("PRODUCT");
			expect(normalizedIdentifiers).not.toContain("TERRITORY");
			expect(normalizedIdentifiers).not.toContain("00681131276352");
		}
	});

	it("does not turn generic lot-code labels into package evidence", () => {
		const alert = normalizeFdaRecallAnnouncement(
			feedItem("example-food-recall"),
			recallPage(
				{ productDescriptions: ["Example salad"] },
				"Review the affected products, lot codes, and package information.",
			),
		);

		expect(alert?.identifiers).toEqual([]);
	});

	it("accepts only valid explicitly labeled UPCs from FDA recall pages", () => {
		const alert = normalizeFdaRecallAnnouncement(
			feedItem("example-food-recall"),
			recallPage(
				{
					brandNames: ["Marketside"],
					productDescriptions: ["Shredded iceberg lettuce"],
				},
				`
				<p>UPC: 681131328944</p>
				<p>UPC: 681131328951</p>
				<p>UPC: 681131328968</p>
				<p>UPC: 681131532099</p>
				<p>UPC: 681131532999</p>
				<p>Lot code: LETTUCE-26</p>
			`,
			),
		);

		const values =
			alert?.identifiers.map(({ normalizedValue }) => normalizedValue) ?? [];
		expect(values).toEqual(
			expect.arrayContaining([
				"00681131328944",
				"00681131328951",
				"00681131328968",
				"00681131532099",
				"LETTUCE-26",
			]),
		);
		expect(values).not.toContain("00681131532999");
	});

	it("reads UPCs that FDA recall pages print in spaced or hyphenated groups", () => {
		const alert = normalizeFdaRecallAnnouncement(
			feedItem("example-food-recall"),
			recallPage(
				{ productDescriptions: ["Breakfast wrap", "Baby spring mix"] },
				// The Amy's Kitchen and organicgirl notices of December 2026. FDA's
				// organicgirl page printed 0 95203 00124 0, whose check digit is wrong, so
				// that row stores nothing; the first row carries the valid digit. The last
				// row's 1 012345 678905 is invalid too, and the valid 012345678905 inside it
				// is not read.
				`
				<p>Consumer Unit UPC : 0-42272-00807-0 Lot Code : 30I1626J</p>
				<table>
					<tr><th>Name of Product</th><th>UPC</th><th>Use-By Date</th></tr>
					<tr><td>Baby Spring Mix</td><td>0 95203 00124 4<br>Located on the reverse side</td><td>Dec 21, 2026</td></tr>
					<tr><td>Baby Spring Mix, 5 oz</td><td>0 95203 00124 0</td><td>Dec 21, 2026</td></tr>
					<tr><td>Baby Spring Mix, 1 lb</td><td>1 012345 678905</td><td>Dec 21, 2026</td></tr>
				</table>
			`,
			),
		);

		expect(
			alert?.identifiers
				.filter(({ type }) => type === "upc")
				.map(({ normalizedValue, sourceText }) => [
					normalizedValue,
					sourceText,
				]),
		).toEqual([
			["00042272008070", "0-42272-00807-0"],
			["00095203001244", "0 95203 00124 4"],
		]);
	});

	it("extracts the current FDA exact-barcode recall corpus and affected lots", () => {
		const currentRecallFixtures = [
			{
				slug: "everything-sprouts-llc-recalls-alfalfa-sprouts-due-potential-e-coli-and-salmonella-risk",
				summary: {
					companyName: "Everything Sprouts, LLC",
					brandNames: ["Everything Sprouts", "Calco"],
					productDescriptions: ["Alfalfa Sprouts"],
					reason:
						"Potential Salmonella and Shiga toxin-producing E. coli contamination",
				},
				bodyHtml:
					"The containers bear the following bar codes: 860014523113, 860014523120, and 850079470149. Lot 222; Lot 223; Lot 225; Lot 226; Lot 230",
				expectedIdentifiers: [
					"00860014523113",
					"00860014523120",
					"00850079470149",
					"222",
					"223",
					"225",
					"226",
					"230",
				],
			},
			{
				slug: "hampton-grocers-inc-recalls-its-8-ounce-packages-lacnola-lactation-granola-because-possible-health",
				summary: {
					companyName: "The Hampton Grocer, Inc.",
					brandNames: ["The Hampton Grocer"],
					productDescriptions: ["Lacnola Lactation Granola"],
					reason: "Potential Salmonella contamination",
				},
				bodyHtml:
					"UPC: 850035324554. Lot HGLC-102125. Lot HGLC-021326. Best by 21OCT2026. Best by 13FEB2027.",
				expectedIdentifiers: [
					"00850035324554",
					"HGLC-102125",
					"HGLC-021326",
					"21OCT2026",
					"13FEB2027",
				],
			},
		];

		for (const fixture of currentRecallFixtures) {
			const alert = normalizeFdaRecallAnnouncement(
				feedItem(fixture.slug),
				recallPage(fixture.summary, fixture.bodyHtml),
			);
			const normalizedIdentifiers =
				alert?.identifiers.map(({ normalizedValue }) => normalizedValue) ?? [];
			expect(normalizedIdentifiers).toEqual(
				expect.arrayContaining(fixture.expectedIdentifiers),
			);
		}
	});

	it("skips announcements that aren't human food or whose page has no summary", () => {
		expect(
			normalizeFdaRecallAnnouncement(
				feedItem("example-pet-food-recall"),
				recallPage({
					productTypes: [
						"Animal &amp; Veterinary",
						"Pet Food",
						"Food &amp; Beverages",
					],
					productDescriptions: ["Canine food"],
				}),
			),
		).toBeNull();
		expect(
			normalizeFdaRecallAnnouncement(
				feedItem("example-food-recall"),
				"<html><body><p>This page has moved.</p></body></html>",
			),
		).toBeNull();
		// A summary without a product description names nothing to match.
		expect(
			normalizeFdaRecallAnnouncement(
				feedItem("example-food-recall"),
				recallPage({ productDescriptions: [] }),
			),
		).toBeNull();
	});

	it("ingests a current FDA announcement even when openFDA has no enforcement record", async () => {
		const pageRequests: string[] = [];
		const fetchMock = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
				return new Response("", { status: 404 });
			}
			if (url === FDA_RECALL_FEED_URL) {
				return new Response(
					recallFeed([
						{
							slug: "taylor-fresh-foods-recalls-iceberg-lettuce-central-mexico-because-possible-health-risk",
							pubDate: "Sat, 18 Jul 2026 07:40:00 EDT",
						},
					]),
					{
						status: 200,
						headers: {
							"content-type": "application/rss+xml; charset=utf-8",
							etag: '"taylor-fixture"',
						},
					},
				);
			}
			pageRequests.push(url);
			return new Response(
				recallPage({
					publishDate: "July 18, 2026",
					companyName: "Taylor Fresh Foods",
					productDescriptions: ["Iceberg lettuce"],
					reason: "Possible Cyclospora Contamination",
				}),
				{ status: 200 },
			);
		});
		vi.stubGlobal("fetch", fetchMock);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-08-14T00:00:00.000Z"));

		try {
			const page = await fetchOpenFdaAlertPage(
				"2026-08-14T00:00:00.000Z",
				{},
				100,
			);

			expect(pageRequests).toEqual([
				"https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/taylor-fresh-foods-recalls-iceberg-lettuce-central-mexico-because-possible-health-risk",
			]);
			expect(page.alerts).toHaveLength(1);
			expect(page.alerts[0].normalizedAlert).toMatchObject({
				productDescription: "Iceberg lettuce",
				reason: "Possible Cyclospora Contamination",
				sourceUpdatedAt: "2026-07-18T11:40:00.000Z",
			});
			expect(page.nextCursor).toMatchObject({
				fdaAnnouncementSweepComplete: true,
				fdaAnnouncementParserVersion: 4,
				fdaAnnouncementEtag: '"taylor-fixture"',
			});
		} finally {
			vi.unstubAllGlobals();
			vi.useRealTimers();
		}
	});

	it("reads each FDA recall page in the feed once, over HTTPS", async () => {
		const pageRequests: string[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: string | URL | Request) => {
				const url = String(input);
				if (url.startsWith("https://api.fda.gov/")) {
					return new Response(JSON.stringify({ results: [] }), {
						status: 200,
					});
				}
				if (url === FDA_RECALL_FEED_URL) {
					return new Response(
						recallFeed([
							{
								slug: "first-food-recall",
								pubDate: "Mon, 24 Aug 2026 10:00:00 EDT",
							},
							{
								slug: "first-food-recall",
								pubDate: "Mon, 24 Aug 2026 10:00:00 EDT",
							},
							{
								slug: "outbreak",
								pubDate: "Mon, 24 Aug 2026 11:00:00 EDT",
								link: "http://www.fda.gov/food/outbreaks-foodborne-illness",
							},
							{
								slug: "elsewhere",
								pubDate: "Mon, 24 Aug 2026 12:00:00 EDT",
								link: "https://example.com/safety/recalls-market-withdrawals-safety-alerts/elsewhere",
							},
							{
								slug: "second-food-recall",
								pubDate: "Mon, 24 Aug 2026 23:30:00 EDT",
							},
						]),
						{ status: 200 },
					);
				}
				pageRequests.push(url);
				return new Response(recallPage({ publishDate: null }), {
					status: 200,
				});
			}),
		);

		try {
			const page = await fetchOpenFdaAlertPage(
				null,
				{
					fdaAnnouncementParserVersion: 4,
					fdaAnnouncementCutoffDate: "2026-08-01",
				},
				100,
			);

			expect(pageRequests).toEqual([
				"https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/first-food-recall",
				"https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/second-food-recall",
			]);
			// 23:30 EDT is the next day in UTC; the date stays the one FDA printed.
			expect(
				page.alerts.map(({ normalizedAlert }) => [
					normalizedAlert.reportDate,
					normalizedAlert.sourceUpdatedAt,
				]),
			).toEqual([
				["2026-08-24", "2026-08-24T14:00:00.000Z"],
				["2026-08-24", "2026-08-25T03:30:00.000Z"],
			]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("replays recent FDA announcements after the announcement parser changes", async () => {
		const feedRequests: Headers[] = [];
		const fetchMock = vi.fn(
			async (input: string | URL | Request, init?: RequestInit) => {
				const url = String(input);
				if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
					return new Response("", { status: 404 });
				}
				if (url === FDA_RECALL_FEED_URL) {
					feedRequests.push(new Headers(init?.headers));
					return new Response(
						recallFeed([
							{
								slug: "kettle-cuisine-recalls-marketside-tomato-bisque-soup-kit-sold-exclusively-walmart-stores-because",
								pubDate: "Fri, 14 Aug 2026 10:00:00 EDT",
							},
						]),
						{ status: 200, headers: { etag: '"current-fixture"' } },
					);
				}
				return new Response(
					recallPage(
						{
							companyName: "Kettle Cuisine",
							brandNames: ["Marketside"],
							productDescriptions: ["Tomato Bisque Soup Kit"],
						},
						"<table><tr><th>UPC</th></tr><tr><td>194346474004</td></tr></table>",
					),
					{ status: 200 },
				);
			},
		);
		vi.stubGlobal("fetch", fetchMock);

		try {
			const page = await fetchOpenFdaAlertPage(
				"2026-08-25T00:00:00.000Z",
				{
					fdaAnnouncementSweepComplete: true,
					fdaAnnouncementParserVersion: 3,
					fdaAnnouncementEtag: '"stale-fixture"',
				},
				100,
			);

			expect(feedRequests).toHaveLength(1);
			expect(feedRequests[0].has("if-none-match")).toBe(false);
			expect(feedRequests[0].get("accept")).toContain("application/rss+xml");
			expect(page.alerts[0].normalizedAlert.identifiers).toContainEqual(
				expect.objectContaining({
					type: "upc",
					normalizedValue: "00194346474004",
				}),
			);
			expect(page.nextCursor).toMatchObject({
				fdaAnnouncementParserVersion: 4,
				fdaAnnouncementSweepComplete: true,
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("reads every enforcement record again once after the enforcement parser changes", async () => {
		const enforcementRequests: URL[] = [];
		let enforcementAvailable = true;
		const enforcementRecord = (index: number) => ({
			recall_number: `F-02${index}-2021`,
			status: "Terminated",
			product_description: `Example snack ${index}, UPC 0 12345 67890 5`,
			report_date: "20210105",
		});
		const fetchMock = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
				if (!enforcementAvailable) throw new TypeError("network unavailable");
				const request = new URL(url);
				enforcementRequests.push(request);
				const results =
					request.searchParams.get("skip") === "0"
						? [enforcementRecord(1), enforcementRecord(2)]
						: [];
				return new Response(JSON.stringify({ results }), { status: 200 });
			}
			if (url === FDA_RECALL_FEED_URL) {
				return new Response(recallFeed([]), { status: 200 });
			}
			throw new TypeError("unexpected request");
		});
		vi.stubGlobal("fetch", fetchMock);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-27T08:00:00.000Z"));

		try {
			// A cursor saved before the enforcement parser had a version.
			const first = await fetchOpenFdaAlertPage(
				"2026-12-27T06:00:00.000Z",
				{ startDate: "20261220", skip: 0 },
				2,
			);
			expect(enforcementRequests[0].searchParams.get("search")).toBe(
				"report_date:[20200101 TO 99991231]",
			);
			expect(enforcementRequests[0].searchParams.get("skip")).toBe("0");
			expect(first.alerts[0].normalizedAlert.identifiers).toContainEqual(
				expect.objectContaining({
					type: "upc",
					normalizedValue: "00012345678905",
				}),
			);
			expect(first.nextCursor).toMatchObject({
				startDate: "20200101",
				skip: 2,
				openFdaEnforcementParserVersion: 1,
				hasMore: true,
			});

			// A failed enforcement read keeps the replay's place.
			enforcementAvailable = false;
			const failed = await fetchOpenFdaAlertPage(
				"2026-12-27T06:00:00.000Z",
				first.nextCursor,
				2,
			);
			expect(failed.nextCursor).toMatchObject({
				startDate: "20200101",
				skip: 2,
				openFdaEnforcementParserVersion: 1,
			});

			enforcementAvailable = true;
			const last = await fetchOpenFdaAlertPage(
				"2026-12-27T06:00:00.000Z",
				failed.nextCursor,
				2,
			);
			expect(enforcementRequests[1].searchParams.get("search")).toBe(
				"report_date:[20200101 TO 99991231]",
			);
			expect(enforcementRequests[1].searchParams.get("skip")).toBe("2");
			expect(last.nextCursor).toMatchObject({
				startDate: "20261220",
				skip: 0,
				openFdaEnforcementParserVersion: 1,
				hasMore: false,
			});

			// With the current version, the next run reads only the recent week.
			await fetchOpenFdaAlertPage(
				"2026-12-27T08:00:00.000Z",
				last.nextCursor,
				2,
			);
			expect(enforcementRequests[2].searchParams.get("search")).toBe(
				"report_date:[20261220 TO 99991231]",
			);
		} finally {
			vi.unstubAllGlobals();
			vi.useRealTimers();
		}
	});

	it("keeps FDA announcement coverage when the enforcement endpoint is unavailable", async () => {
		const fetchMock = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
				throw new TypeError("network unavailable");
			}
			if (url === FDA_RECALL_FEED_URL) {
				return new Response(
					recallFeed([
						{
							slug: "example-food-recall",
							pubDate: "Fri, 14 Aug 2026 10:00:00 EDT",
						},
					]),
					{ status: 200 },
				);
			}
			return new Response(recallPage(), { status: 200 });
		});
		vi.stubGlobal("fetch", fetchMock);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-08-25T00:00:00.000Z"));

		try {
			const page = await fetchOpenFdaAlertPage(null, {}, 100);

			expect(page.alerts).toHaveLength(1);
			expect(page.sourceErrors).toEqual([
				{
					source: "open-fda-enforcement",
					code: "provider_unavailable",
				},
			]);
		} finally {
			vi.unstubAllGlobals();
			vi.useRealTimers();
		}
	});

	it("keeps enforcement coverage when the FDA recall feed is unavailable", async () => {
		const fetchMock = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
				return new Response(
					JSON.stringify({
						results: [
							{
								recall_number: "F-0005-2026",
								status: "Ongoing",
								product_description: "Example recalled food",
								report_date: "20260814",
							},
						],
					}),
					{ status: 200 },
				);
			}
			return new Response("Unavailable", { status: 503 });
		});
		vi.stubGlobal("fetch", fetchMock);

		try {
			const page = await fetchOpenFdaAlertPage(null, {}, 100);

			expect(page.alerts).toHaveLength(1);
			expect(page.sourceErrors).toEqual([
				{
					source: "fda-recall-announcements",
					code: "provider_unavailable",
					status: 503,
				},
			]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("fails the FDA announcements when FDA refuses every recall page", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: string | URL | Request) => {
				const url = new URL(String(input));
				if (url.hostname === "api.fda.gov") {
					return new Response(JSON.stringify({ results: [] }), {
						status: 200,
					});
				}
				if (!url.searchParams.has("sourcePath")) {
					return new Response(
						recallFeed([
							{
								slug: "first-food-recall",
								pubDate: "Mon, 24 Aug 2026 10:00:00 EDT",
							},
							{
								slug: "second-food-recall",
								pubDate: "Mon, 24 Aug 2026 11:00:00 EDT",
							},
						]),
						{ status: 200, headers: { etag: '"two-recalls"' } },
					);
				}
				return new Response(
					JSON.stringify({
						message: "The official recall source refused the request.",
						upstreamStatus: 404,
					}),
					{ status: 502, headers: { "content-type": "application/json" } },
				);
			}),
		);
		const cursor = {
			fdaAnnouncementParserVersion: 4,
			fdaAnnouncementCutoffDate: "2026-08-01",
			fdaAnnouncementOffset: 0,
			fdaAnnouncementSweepComplete: false,
		};

		try {
			const page = await fetchOpenFdaAlertPage(null, cursor, 100, undefined, {
				url: "https://blendcalc.example/api/internal/food-safety/fda-recall-source",
				secret: "proxy-secret",
			});

			expect(page.alerts).toEqual([]);
			expect(page.sourceErrors).toEqual([
				{
					source: "fda-recall-announcements",
					code: "provider_unavailable",
					status: 502,
					upstreamStatus: 404,
				},
			]);
			// The announcement cursor stays where it was for the next run.
			expect(page.nextCursor).toMatchObject(cursor);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("keeps the announcements it could read and retries a failed recall page in the next sweep", async () => {
		const feedRequests: Headers[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
				const url = String(input);
				if (url.startsWith("https://api.fda.gov/")) {
					return new Response(JSON.stringify({ results: [] }), {
						status: 200,
					});
				}
				if (url === FDA_RECALL_FEED_URL) {
					feedRequests.push(new Headers(init?.headers));
					return new Response(
						recallFeed(
							[
								"a-first-food-recall",
								"b-second-food-recall",
								"c-third-food-recall",
							].map((slug) => ({
								slug,
								pubDate: "Mon, 24 Aug 2026 10:00:00 EDT",
							})),
						),
						{ status: 200, headers: { etag: '"three-recalls"' } },
					);
				}
				return url.endsWith("/b-second-food-recall")
					? new Response("Not Found", { status: 404 })
					: new Response(recallPage(), { status: 200 });
			}),
		);
		const readIds = (page: Awaited<ReturnType<typeof fetchOpenFdaAlertPage>>) =>
			page.alerts.map(({ normalizedAlert }) => normalizedAlert.externalAlertId);

		try {
			// Two pages a run: the first batch reads one page and misses the other.
			const first = await fetchOpenFdaAlertPage(
				null,
				{
					fdaAnnouncementParserVersion: 4,
					fdaAnnouncementCutoffDate: "2026-08-01",
				},
				2,
			);
			expect(readIds(first)).toEqual(["announcement:a-first-food-recall"]);
			expect(first.sourceErrors).toEqual([]);
			expect(first.nextCursor).toMatchObject({
				fdaAnnouncementOffset: 2,
				fdaAnnouncementSweepHadFailures: true,
				hasMore: true,
			});

			const second = await fetchOpenFdaAlertPage(null, first.nextCursor, 2);
			expect(readIds(second)).toEqual(["announcement:c-third-food-recall"]);
			expect(second.nextCursor).toMatchObject({
				fdaAnnouncementOffset: 0,
				fdaAnnouncementCutoffDate: "2026-08-01",
				fdaAnnouncementSweepComplete: false,
				fdaAnnouncementSweepHadFailures: false,
			});

			// The next sweep reads the feed again in full instead of trusting its ETag.
			await fetchOpenFdaAlertPage(null, second.nextCursor, 2);
			expect(feedRequests).toHaveLength(3);
			expect(feedRequests[2].has("if-none-match")).toBe(false);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("records each FDA feed's own last success", async () => {
		let announcementsAvailable = false;
		const fetchMock = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
				return announcementsAvailable
					? new Response("Unavailable", { status: 503 })
					: new Response(JSON.stringify({ results: [] }), { status: 200 });
			}
			if (url === FDA_RECALL_FEED_URL) {
				return announcementsAvailable
					? new Response(recallFeed([]), { status: 200 })
					: new Response("Unavailable", { status: 503 });
			}
			throw new TypeError("unexpected request");
		});
		vi.stubGlobal("fetch", fetchMock);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-26T05:00:00.000Z"));

		try {
			const enforcementOnly = await fetchOpenFdaAlertPage(
				null,
				{
					feedLastSuccessfulAt: {
						"fda-recall-announcements": "not a time",
						"open-fda-enforcement": "2026-12-20T00:00:00.000Z",
						"retired-feed": "2026-01-01T00:00:00.000Z",
					},
				},
				100,
			);
			expect(enforcementOnly.nextCursor.feedLastSuccessfulAt).toEqual({
				"open-fda-enforcement": "2026-12-26T05:00:00.000Z",
			});

			announcementsAvailable = true;
			vi.setSystemTime(new Date("2026-12-26T08:00:00.000Z"));
			const announcementsOnly = await fetchOpenFdaAlertPage(
				null,
				enforcementOnly.nextCursor,
				100,
			);
			expect(announcementsOnly.nextCursor.feedLastSuccessfulAt).toEqual({
				"fda-recall-announcements": "2026-12-26T08:00:00.000Z",
				"open-fda-enforcement": "2026-12-26T05:00:00.000Z",
			});
		} finally {
			vi.unstubAllGlobals();
			vi.useRealTimers();
		}
	});

	it("uses the protected app relay for the FDA recall feed and recall pages", async () => {
		const fetchMock = vi.fn(
			async (input: string | URL | Request, init?: RequestInit) => {
				const url = new URL(String(input));
				if (url.hostname === "api.fda.gov") {
					return new Response("", { status: 404 });
				}
				const headers = new Headers(init?.headers);
				expect(headers.get("x-blendcalc-food-safety-relay-secret")).toBe(
					"proxy-secret",
				);
				expect(headers.get("authorization")).toBeNull();
				if (!url.searchParams.has("sourcePath")) {
					return new Response(
						recallFeed([
							{
								slug: "example-food-recall",
								pubDate: "Mon, 24 Aug 2026 10:00:00 EDT",
							},
						]),
						{ status: 200 },
					);
				}
				expect(url.searchParams.get("sourcePath")).toBe(
					recallPagePath("example-food-recall"),
				);
				return new Response(
					recallPage(
						{ productDescriptions: ["Example salad"] },
						"<p>UPC: 681131328944</p>",
					),
					{ status: 200 },
				);
			},
		);
		vi.stubGlobal("fetch", fetchMock);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-08-25T00:00:00.000Z"));

		try {
			const page = await fetchOpenFdaAlertPage(null, {}, 100, undefined, {
				url: "https://blendcalc.example/api/internal/food-safety/fda-recall-source",
				secret: "proxy-secret",
				protectionBypassSecret: "deployment-protection-secret",
			});

			expect(page.alerts).toHaveLength(1);
			expect(page.alerts[0].normalizedAlert.identifiers).toContainEqual(
				expect.objectContaining({
					type: "upc",
					normalizedValue: "00681131328944",
				}),
			);
			const proxyRequests = fetchMock.mock.calls.filter(
				([input]) => new URL(String(input)).hostname === "blendcalc.example",
			);
			expect(proxyRequests).toHaveLength(2);
			for (const [, init] of proxyRequests) {
				expect(
					new Headers(init?.headers).get("x-vercel-protection-bypass"),
				).toBe("deployment-protection-secret");
			}
		} finally {
			vi.unstubAllGlobals();
			vi.useRealTimers();
		}
	});

	describe("what a failed recall request records", () => {
		const relay = {
			url: "https://blendcalc.example/api/internal/food-safety/fda-recall-source",
			secret: "proxy-secret",
		};
		const relayAnswer = (body: unknown, status: number) =>
			new Response(JSON.stringify(body), {
				status,
				headers: { "content-type": "application/json" },
			});

		it("records the official source's refusal that the relay passed on", async () => {
			vi.stubGlobal(
				"fetch",
				vi.fn(async () => relayAnswer({ upstreamStatus: 403 }, 502)),
			);

			try {
				const failure = await fetchFsisAlertPage(null, {}, 100, relay).catch(
					(error: unknown) => error,
				);

				expect(failure).toBeInstanceOf(SafetyAlertRequestError);
				expect(failure).toMatchObject({
					code: "access_denied",
					details: { status: 502, upstreamStatus: 403 },
				});
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("blames the relay, not the source, when the relay answers for itself", async () => {
			vi.stubGlobal(
				"fetch",
				vi.fn(async () => relayAnswer({ message: "Unauthorized" }, 401)),
			);

			try {
				const failure = await fetchFsisAlertPage(null, {}, 100, relay).catch(
					(error: unknown) => error,
				);

				expect(failure).toBeInstanceOf(SafetyAlertRequestError);
				expect(failure).toMatchObject({
					code: "relay_error",
					details: { status: 401 },
				});
			} finally {
				vi.unstubAllGlobals();
			}

			vi.stubGlobal(
				"fetch",
				vi.fn(async () => new Response("Forbidden", { status: 403 })),
			);

			try {
				const failure = await fetchFsisAlertPage(null, {}, 100, {}).catch(
					(error: unknown) => error,
				);

				expect(failure).toMatchObject({
					code: "access_denied",
					details: { status: 403 },
				});
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("names the FDA announcement feed and why its relay request failed", async () => {
			for (const [answer, expected] of [
				[
					relayAnswer({ failure: "timeout" }, 503),
					{ code: "request_timed_out", status: 503, failure: "timeout" },
				],
				[
					relayAnswer({ upstreamStatus: 403 }, 502),
					{ code: "access_denied", status: 502, upstreamStatus: 403 },
				],
				[
					new Response("<html>Gateway Timeout</html>", { status: 504 }),
					{ code: "relay_error", status: 504 },
				],
				[
					new Response("The deployment could not be found", { status: 404 }),
					{ code: "relay_error", status: 404 },
				],
				[
					relayAnswer({ message: "Unauthorized" }, 401),
					{ code: "relay_error", status: 401 },
				],
			] as const) {
				vi.stubGlobal(
					"fetch",
					vi.fn(async (input: string | URL | Request) =>
						new URL(String(input)).hostname === "api.fda.gov"
							? new Response(JSON.stringify({ results: [] }), {
									status: 200,
								})
							: answer.clone(),
					),
				);

				try {
					const page = await fetchOpenFdaAlertPage(
						null,
						{},
						100,
						undefined,
						relay,
					);

					expect(page.sourceErrors).toEqual([
						{ source: "fda-recall-announcements", ...expected },
					]);
				} finally {
					vi.unstubAllGlobals();
				}
			}
		});
	});
});
