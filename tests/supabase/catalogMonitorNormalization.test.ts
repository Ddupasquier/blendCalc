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
import type { CatalogMonitorRepository } from "../../supabase/functions/catalog-monitor/catalogMonitorRepository.ts";
import { runCatalogMonitor } from "../../supabase/functions/catalog-monitor/runCatalogMonitor.ts";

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
			// Wording modeled on openFDA recalls from 2020 to 2026 whose barcodes the
			// reader missed until December 31, 2026.
			[
				"words between the label and the barcode",
				"Dumplings, 16 oz. The UPC code is 0 12345 67890 5.",
				["00012345678905"],
			],
			[
				"a package name between the label and the barcode",
				"Ice cream, UPC for QUART: 012345678905 UPC for PINT: 012345678912",
				["00012345678905", "00012345678912"],
			],
			[
				"a pack size between the label and the barcode",
				"Sparkling water, UPC outer carton (8 pack): 0 12345 67892 9",
				["00012345678929"],
			],
			[
				"a label in parentheses",
				"Tortilla chips, UPC 012345678905, (Canada UPC) 0 12345 67891 2",
				["00012345678905", "00012345678912"],
			],
			[
				"a size before each barcode in a list",
				"Dried apricots, UPCs: (2 lb): 012345678905, (5 lb): 012345678912",
				["00012345678905", "00012345678912"],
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
			["a lot number after the label", "Cheese, UPC: N/A, Lot 012345678905"],
			[
				"a case code after the label",
				"Juice, GTIN case code: 1 0012345 67890 2",
			],
			[
				"an item number after the label",
				"Crackers, UPC unavailable, item number 012345678905",
			],
			["a number inside a word", "Snacks, UPC see label ABC012345678905"],
			["a new sentence", "Pasta, UPC not printed. 012345678905"],
			[
				"a misprinted barcode before another code",
				"Salmon, UPC: 01234567890 SSCC: 10012345678902",
			],
			[
				"an invalid check digit after words",
				"Lettuce, UPC code is 681131532999",
			],
		])("stores nothing for %s", (_, description) => {
			expect(barcodesIn(description)).toEqual([]);
		});

		it("stores each barcode in a list that names its package", () => {
			expect(
				barcodesIn(
					"Infant formula powder, 800 g can",
					"UPC Codes: Single Can: 0 12345 67890 5; Club 2PK: 00012345678912; Online 2PK: 012345678929; Travel pack: 0 12345 67893 6; 1-Count Sample Unit Travel Pack: 012345678943",
				),
			).toEqual([
				"00012345678905",
				"00012345678912",
				"00012345678929",
				"00012345678936",
				"00012345678943",
			]);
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

	describe("lot codes and package dates", () => {
		const codesIn = (codeInformation: string) =>
			normalizeOpenFdaAlert({
				recall_number: "F-0102-2027",
				status: "Ongoing",
				product_description: "Example food",
				code_info: codeInformation,
				report_date: "20261220",
			})
				?.identifiers.filter(
					({ type }) => type === "lot_code" || type === "use_by_date",
				)
				.map(({ type, normalizedValue }) => `${type}: ${normalizedValue}`);

		it.each([
			[
				"a list after a codes label",
				"Lot Codes: 130209, 130212",
				["lot_code: 130209", "lot_code: 130212"],
			],
			[
				"a list joined by and",
				"Lot 25247 and 180",
				["lot_code: 180", "lot_code: 25247"],
			],
			[
				"footnote marks",
				"Lot 7099*, 7130*",
				["lot_code: 7099", "lot_code: 7130"],
			],
			["a footnote mark on the label", "Lot code* 6FCB", ["lot_code: 6FCB"]],
			[
				"a label that runs into its code",
				"LOT50011 HH 19115 BEST IF USED BY 11/15/20",
				["lot_code: 50011", "use_by_date: 11/15/20"],
			],
			[
				"a hyphen after each lot",
				"Lot 2426991- Best By Mar 22, 2025 Lot 2426891- Best By Feb 23, 2025",
				[
					"lot_code: 2426891",
					"lot_code: 2426991",
					"use_by_date: FEB 23, 2025",
					"use_by_date: MAR 22, 2025",
				],
			],
			[
				"a lot and a best-by date",
				"Lot #: 22926RC00 Best By: 03/17/27",
				["lot_code: 22926RC00", "use_by_date: 03/17/27"],
			],
			[
				"a spelled-out month",
				"Use by JULY 9, 2027",
				["use_by_date: JULY 9, 2027"],
			],
			["an abbreviated label", "EXP 08/03/27", ["use_by_date: 08/03/27"]],
			[
				"the day before the month",
				"Best Before 22 DEC 2026",
				["use_by_date: 22 DEC 2026"],
			],
			[
				"a plant code after the date",
				"Best By: APR1327PCA, SEP2427PC1",
				["use_by_date: APR1327PCA", "use_by_date: SEP2427PC1"],
			],
			[
				"a month and year at the end of a sentence",
				"Expiration date 09/2028. Sold in Ohio.",
				["use_by_date: 09/2028"],
			],
			[
				"a month and year joined by a hyphen",
				"Best by OCT-2025",
				["use_by_date: OCT-2025"],
			],
			[
				"extra spaces inside a date",
				"Best By MAR 26  2025",
				["use_by_date: MAR 26 2025"],
			],
			[
				"slashes after the month",
				"Best by NOV/26/2027 624 R24107",
				["use_by_date: NOV/26/2027"],
			],
			[
				"a range between two dates",
				"Best by dates between 11/30/25 and 12/15/25",
				["use_by_date: 11/30/25", "use_by_date: 12/15/25"],
			],
			[
				"a range from one date through another",
				"Use by dates from 11 DEC 2025 through 20 DEC 2025",
				["use_by_date: 11 DEC 2025", "use_by_date: 20 DEC 2025"],
			],
			[
				"a range joined by a hyphen",
				"Best by date range is 12/29/24 - 01/15/25",
				["use_by_date: 01/15/25", "use_by_date: 12/29/24"],
			],
			[
				"dates on or before a date",
				"Sell by dates on or before 10/15/24",
				["use_by_date: 10/15/24"],
			],
			[
				"dates before a date",
				"All products with Best By Date before 01/15/2027",
				["use_by_date: 01/15/2027"],
			],
			[
				"dates up to a date",
				"All Use By Dates up to 6/14/26.",
				["use_by_date: 6/14/26"],
			],
			[
				"a label that runs into its date",
				"Use by3/14/2022, 3/15/2022",
				["use_by_date: 3/14/2022", "use_by_date: 3/15/2022"],
			],
			[
				"a weekday before each date",
				"Must Use By: Tue 06/27/23 Must Use By: Wed 06/28/23",
				["use_by_date: 06/27/23", "use_by_date: 06/28/23"],
			],
			[
				"a day and month without a year",
				"Best By: 12 DEC",
				["use_by_date: 12 DEC"],
			],
			[
				"a month and day without a year",
				"BEST BY Apr 10 480906",
				["use_by_date: APR 10"],
			],
			[
				"the month between slashes",
				"Lot 1071GY0A Best By 12/MAR/2022 GY",
				["lot_code: 1071GY0A", "use_by_date: 12/MAR/2022"],
			],
			[
				"a comma after the date label",
				"Lot # 111-2023021 and Best by date, January 2026",
				["lot_code: 111-2023021", "use_by_date: JANUARY 2026"],
			],
			[
				"lots paired with dates by a slash",
				"Lot / Best By: FED310852 / 04/18/2024, FED310951 / 04/19/2024",
				[
					"lot_code: FED310852",
					"lot_code: FED310951",
					"use_by_date: 04/18/2024",
					"use_by_date: 04/19/2024",
				],
			],
			[
				"lots paired with dates by a comma",
				"Lot code, Best By: 11775A, 12/27/2026; 21775A, 12/28/2026",
				[
					"lot_code: 11775A",
					"lot_code: 21775A",
					"use_by_date: 12/27/2026",
					"use_by_date: 12/28/2026",
				],
			],
			[
				"a sentence that excludes other codes",
				"Lot Code: 30I1626J Best By: 09/2028. No other products or lot codes are affected, including other units from lot code 30I1626.",
				["lot_code: 30I1626J", "use_by_date: 09/2028"],
			],
		])("stores the codes in %s", (_, codeInformation, expected) => {
			expect(codesIn(codeInformation)).toEqual(expected);
		});

		// Wording modeled on FDA notices of December 2026 whose words were stored as
		// lot codes (AND, WAS, HAVE, BECAUSE) or package dates.
		it.each([
			[
				"words after a lot label",
				"Lot and best by dates are printed on the bottom of each jar",
			],
			[
				"a sentence about the lot",
				"The lot was distributed to stores in Ohio because of demand",
			],
			[
				"a sentence about purchases",
				"Consumers who purchased products from these lots have been notified",
			],
			[
				"where the date is printed",
				"Use by CAN BE FOUND IN UPPER right corner",
			],
			["a date label without a date", "Best by date is located on the lid"],
			[
				"codes named only to exclude them",
				"No other products or lot codes are affected, including other units from lot code 30I1626.",
			],
		])("stores no code for %s", (_, codeInformation) => {
			expect(codesIn(codeInformation)).toEqual([]);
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

	it("reads lots and dates from FDA recall tables however they are laid out", () => {
		const codesOn = (bodyHtml: string) =>
			normalizeFdaRecallAnnouncement(
				feedItem("example-food-recall"),
				recallPage({ productDescriptions: ["Example food"] }, bodyHtml),
			)
				?.identifiers.filter(
					({ type }) => type === "lot_code" || type === "use_by_date",
				)
				.map(({ type, normalizedValue }) => `${type}: ${normalizedValue}`);

		// A header row names the columns. Footnote marks, wrapped lines and notes beside
		// a date are not part of a code, and a cell without one stores nothing.
		expect(
			codesOn(`
				<table>
					<tr><th>Product</th><th>Lot Code</th><th>Best By</th></tr>
					<tr><td>Whole milk</td><td>N345-CB17262-16A-G*</td><td>May 16,<br>2027</td></tr>
					<tr><td>Skim milk</td><td>6FCB 04 D2215</td><td>DEC 21, 2026 Located on the cap</td></tr>
					<tr><td>Cream</td><td>See the cap</td><td>All dates</td></tr>
				</table>
			`),
		).toEqual([
			"lot_code: 6FCB 04 D2215",
			"lot_code: N345-CB17262-16A-G",
			"use_by_date: DEC 21, 2026",
			"use_by_date: MAY 16, 2027",
		]);

		// The first cell of a row can name the codes beside it, as on FDA's Ballerina Farm
		// notice of December 2026, and a table without a header can name each code in its
		// own cell, as on the Klein's notice of the same month.
		expect(
			codesOn(`
				<table>
					<tr><th>Product</th><th>Tomato relish, 8 oz</th><th>Pear sauce, 8 oz</th></tr>
					<tr><td>Lot Code(s)*</td><td>112026</td><td>BF112526</td></tr>
					<tr><td>Best By</td><td>DEC 28, 2026</td><td>DEC 30, 2026</td></tr>
				</table>
				<p>* The lot code is printed on the lid.</p>
				<table>
					<tr><td><strong>Vanilla ice cream, 1 pint</strong></td><td>EXP 08/03/27</td><td>LOT #98701524</td></tr>
				</table>
			`),
		).toEqual([
			"lot_code: 112026",
			"lot_code: 98701524",
			"lot_code: BF112526",
			"use_by_date: 08/03/27",
			"use_by_date: DEC 28, 2026",
			"use_by_date: DEC 30, 2026",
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
				expectedCodeInformation: "Lots 222, 223, 225, 226, 230",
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
				expectedCodeInformation:
					"Lots HGLC-021326, HGLC-102125. Date codes 13FEB2027; 21OCT2026",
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
			expect(alert?.codeInformation).toBe(fixture.expectedCodeInformation);
		}
	});

	it("names each kind of code a recalled product's sheet asks users to check", () => {
		const codeInformationOn = (bodyHtml: string) =>
			normalizeFdaRecallAnnouncement(
				feedItem("example-food-recall"),
				recallPage({ productDescriptions: ["Example food"] }, bodyHtml),
			)?.codeInformation;

		expect(codeInformationOn("Lot code: 30I1626J. Best By: 09/2028.")).toBe(
			"Lot 30I1626J. Date code 09/2028",
		);
		expect(
			codeInformationOn(`
				<table>
					<tr><th>Product</th><th>Use-By Date</th></tr>
					<tr><td>Baby spring mix</td><td>Dec 21, 2026</td></tr>
					<tr><td>Spring mix</td><td>Dec 28, 2026</td></tr>
				</table>
			`),
		).toBe("Date codes Dec 21, 2026; Dec 28, 2026");
		// Barcodes are matched exactly, so they are not codes to check.
		expect(codeInformationOn("UPC: 681131328944")).toBeNull();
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
				fdaAnnouncementParserVersion: 6,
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
					fdaAnnouncementParserVersion: 6,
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
					fdaAnnouncementParserVersion: 5,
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
				fdaAnnouncementParserVersion: 6,
				fdaAnnouncementSweepComplete: true,
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});

	describe("openFDA enforcement records compared with their stored copies", () => {
		const ALL_RECORDS = "report_date:[20200101 TO 99991231]";
		const enforcementRecord = (
			recallNumber: string,
			changes: Record<string, string> = {},
		) => ({
			recall_number: recallNumber,
			event_id: "97001",
			status: "Ongoing",
			product_description: `Example snack ${recallNumber}, UPC 0 12345 67890 5`,
			report_date: "20260305",
			...changes,
		});
		// openFDA's answer to a request over `records`, listed newest first: the page asked
		// for, the date it last published its data and how many records match. A page
		// with no record is its 404, which names neither.
		const openFdaData =
			(records: unknown[], dataDate: string) => (request: URL) => {
				const skip = Number(request.searchParams.get("skip"));
				const limit = Number(request.searchParams.get("limit"));
				const page = records.slice(skip, skip + limit);
				return page.length === 0
					? new Response(
							JSON.stringify({
								error: { code: "NOT_FOUND", message: "No matches found!" },
							}),
							{ status: 404 },
						)
					: new Response(
							JSON.stringify({
								meta: {
									last_updated: dataDate,
									results: { skip, limit, total: records.length },
								},
								results: page,
							}),
							{ status: 200 },
						);
			};
		// Answers every enforcement request and lists what was asked; the FDA feed is empty.
		const stubOpenFda = (answer: (request: URL) => Response) => {
			const requests: URL[] = [];
			vi.stubGlobal(
				"fetch",
				vi.fn(async (input: string | URL | Request) => {
					const url = String(input);
					if (url.startsWith("https://api.fda.gov/food/enforcement.json")) {
						const request = new URL(url);
						requests.push(request);
						return answer(request);
					}
					if (url === FDA_RECALL_FEED_URL) {
						return new Response(recallFeed([]), { status: 200 });
					}
					throw new TypeError("unexpected request");
				}),
			);
			return requests;
		};
		const asked = (request: URL) => [
			request.searchParams.get("search"),
			request.searchParams.get("limit"),
			request.searchParams.get("skip"),
		];
		const alertIds = (
			page: Awaited<ReturnType<typeof fetchOpenFdaAlertPage>>,
		) =>
			page.alerts.map(({ normalizedAlert }) => normalizedAlert.externalAlertId);
		const storedCopy = async (record: Record<string, unknown>) => {
			const normalizedAlert = normalizeOpenFdaAlert(record)!;
			return {
				external_alert_id: normalizedAlert.externalAlertId,
				current_content_hash: await hashJson(normalizedAlert),
			};
		};
		// The stored records were last compared with the data openFDA published on
		// December 16, which held three records.
		const comparedCursor = {
			skip: 0,
			openFdaEnforcementParserVersion: 3,
			openFdaEnforcementDatasetDate: "2026-12-16",
			openFdaEnforcementRecordCount: 3,
			openFdaEnforcementComparedAt: "2026-12-17T09:00:00.000Z",
		};

		it("ends a recall FDA ended months after its report date and writes only what changed", async () => {
			const terminated = enforcementRecord("F-0412-2026", {
				status: "Terminated",
				termination_date: "20261218",
			});
			const completed = enforcementRecord("F-0414-2026", {
				status: "Completed",
			});
			const unchanged = enforcementRecord("F-0413-2026");
			// FDA published this record three weeks after its report date.
			const publishedLate = enforcementRecord("F-0301-2027", {
				report_date: "20261125",
			});
			const records = [publishedLate, terminated, unchanged, completed];
			const requests = stubOpenFda(openFdaData(records, "2026-12-23"));
			const stored = [
				await storedCopy(enforcementRecord("F-0412-2026")),
				await storedCopy(unchanged),
				await storedCopy(enforcementRecord("F-0414-2026")),
			];
			const readEnforcementContentHashes = vi.fn(
				async (externalAlertIds: string[]) =>
					stored.filter((record) =>
						externalAlertIds.includes(record.external_alert_id),
					),
			);
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date("2026-12-24T10:00:00.000Z"));

			try {
				const page = await fetchOpenFdaAlertPage(
					"2026-12-24T08:00:00.000Z",
					comparedCursor,
					100,
					undefined,
					{},
					{ readEnforcementContentHashes },
				);

				// One request for the data's date, then the newest page of every record.
				expect(requests.map(asked)).toEqual([
					[ALL_RECORDS, "1", "0"],
					[ALL_RECORDS, "100", "0"],
				]);
				expect(requests[1].searchParams.get("sort")).toBe("report_date:desc");
				expect(readEnforcementContentHashes).toHaveBeenCalledWith([
					"F-0301-2027",
					"F-0412-2026",
					"F-0413-2026",
					"F-0414-2026",
				]);
				expect(alertIds(page)).toEqual([
					"F-0301-2027",
					"F-0412-2026",
					"F-0414-2026",
				]);
				expect(page.alerts[1].normalizedAlert).toMatchObject({
					reportDate: "2026-03-05",
					status: "Terminated",
					terminatedAt: "2026-12-18",
					isActive: false,
				});
				expect(page.alerts[2].normalizedAlert).toMatchObject({
					reportDate: "2026-03-05",
					status: "Completed",
					isActive: false,
				});
				expect(page.unchangedAlerts).toBe(1);
				expect(page.nextCursor).toMatchObject({
					skip: 0,
					openFdaEnforcementParserVersion: 3,
					openFdaEnforcementDatasetDate: "2026-12-23",
					openFdaEnforcementRecordCount: 4,
					openFdaEnforcementComparedAt: "2026-12-24T10:00:00.000Z",
					hasMore: false,
				});
				expect(page.nextCursor).not.toHaveProperty("startDate");
			} finally {
				vi.unstubAllGlobals();
				vi.useRealTimers();
			}
		});

		it("asks only which data openFDA holds until that changes or a week passes", async () => {
			const records = [
				enforcementRecord("F-0003-2026"),
				enforcementRecord("F-0002-2026"),
				enforcementRecord("F-0001-2026"),
			];
			const requests = stubOpenFda((request) =>
				openFdaData(records, "2026-12-16")(request),
			);
			const readEnforcementContentHashes = vi.fn(async () => []);
			const compare = (cursor: Record<string, unknown>) =>
				fetchOpenFdaAlertPage(
					null,
					cursor,
					100,
					undefined,
					{},
					{ readEnforcementContentHashes },
				);
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date("2026-12-20T10:00:00.000Z"));

			try {
				const unchanged = await compare(comparedCursor);
				expect(requests.map(asked)).toEqual([[ALL_RECORDS, "1", "0"]]);
				expect(unchanged.alerts).toEqual([]);
				expect(readEnforcementContentHashes).not.toHaveBeenCalled();
				expect(unchanged.nextCursor).toMatchObject({
					...comparedCursor,
					hasMore: false,
				});

				// One record more starts a comparison although openFDA's date has not moved.
				records.unshift(
					enforcementRecord("F-0301-2027", { report_date: "20261125" }),
				);
				const grown = await compare(unchanged.nextCursor);
				expect(requests.slice(1).map(asked)).toEqual([
					[ALL_RECORDS, "1", "0"],
					[ALL_RECORDS, "100", "0"],
				]);
				expect(alertIds(grown)).toContain("F-0301-2027");
				expect(grown.nextCursor).toMatchObject({
					openFdaEnforcementDatasetDate: "2026-12-16",
					openFdaEnforcementRecordCount: 4,
					openFdaEnforcementComparedAt: "2026-12-20T10:00:00.000Z",
					hasMore: false,
				});

				// Six days later openFDA still holds the data that was compared.
				vi.setSystemTime(new Date("2026-12-26T10:00:00.000Z"));
				const idle = await compare(grown.nextCursor);
				expect(requests.slice(3).map(asked)).toEqual([[ALL_RECORDS, "1", "0"]]);
				expect(idle.alerts).toEqual([]);

				// Eight days after the last comparison, the same data is compared again.
				vi.setSystemTime(new Date("2026-12-28T11:00:00.000Z"));
				const weekly = await compare(idle.nextCursor);
				expect(requests.slice(4).map(asked)).toEqual([
					[ALL_RECORDS, "1", "0"],
					[ALL_RECORDS, "100", "0"],
				]);
				expect(alertIds(weekly)).toHaveLength(4);
				expect(weekly.nextCursor).toMatchObject({
					skip: 0,
					openFdaEnforcementDatasetDate: "2026-12-16",
					openFdaEnforcementRecordCount: 4,
					openFdaEnforcementComparedAt: "2026-12-28T11:00:00.000Z",
					hasMore: false,
				});
			} finally {
				vi.unstubAllGlobals();
				vi.useRealTimers();
			}
		});

		it("compares one page a run after the parser changes and keeps its place when a read fails", async () => {
			const records = [
				enforcementRecord("F-0003-2026"),
				enforcementRecord("F-0002-2026"),
				enforcementRecord("F-0001-2026"),
			];
			let enforcementAvailable = true;
			const requests = stubOpenFda((request) => {
				if (!enforcementAvailable) throw new TypeError("network unavailable");
				return openFdaData(records, "2026-12-16")(request);
			});
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date("2026-12-18T08:00:00.000Z"));

			try {
				// Compared a day ago with this data, but by the earlier parser.
				const first = await fetchOpenFdaAlertPage(
					"2026-12-18T06:00:00.000Z",
					{ ...comparedCursor, openFdaEnforcementParserVersion: 2 },
					2,
				);
				expect(requests.map(asked)).toEqual([
					[ALL_RECORDS, "1", "0"],
					[ALL_RECORDS, "2", "0"],
				]);
				expect(alertIds(first)).toEqual(["F-0003-2026", "F-0002-2026"]);
				expect(first.alerts[0].normalizedAlert.identifiers).toContainEqual(
					expect.objectContaining({
						type: "upc",
						normalizedValue: "00012345678905",
					}),
				);
				expect(first.nextCursor).toMatchObject({
					skip: 2,
					openFdaEnforcementParserVersion: 3,
					openFdaEnforcementDatasetDate: "2026-12-16",
					openFdaEnforcementRecordCount: 3,
					hasMore: true,
				});

				// A failed read keeps the comparison's place.
				enforcementAvailable = false;
				const failed = await fetchOpenFdaAlertPage(
					"2026-12-18T06:00:00.000Z",
					first.nextCursor,
					2,
				);
				expect(failed.sourceErrors).toEqual([
					{ source: "open-fda-enforcement", code: "provider_unavailable" },
				]);
				expect(failed.nextCursor).toMatchObject({
					skip: 2,
					openFdaEnforcementParserVersion: 3,
					openFdaEnforcementDatasetDate: "2026-12-16",
					openFdaEnforcementRecordCount: 3,
				});

				enforcementAvailable = true;
				const last = await fetchOpenFdaAlertPage(
					"2026-12-18T06:00:00.000Z",
					failed.nextCursor,
					2,
				);
				expect(asked(requests.at(-1)!)).toEqual([ALL_RECORDS, "2", "2"]);
				expect(alertIds(last)).toEqual(["F-0001-2026"]);
				expect(last.nextCursor).toMatchObject({
					skip: 0,
					openFdaEnforcementParserVersion: 3,
					openFdaEnforcementDatasetDate: "2026-12-16",
					openFdaEnforcementComparedAt: "2026-12-18T08:00:00.000Z",
					hasMore: false,
				});
			} finally {
				vi.unstubAllGlobals();
				vi.useRealTimers();
			}
		});

		it("starts over when openFDA publishes new data during a comparison", async () => {
			const records = [
				enforcementRecord("F-0004-2026"),
				enforcementRecord("F-0003-2026"),
				enforcementRecord("F-0002-2026"),
				enforcementRecord("F-0001-2026"),
			];
			const requests = stubOpenFda(openFdaData(records, "2026-12-23"));

			try {
				const page = await fetchOpenFdaAlertPage(
					null,
					{ ...comparedCursor, skip: 2 },
					2,
				);

				expect(requests.map(asked)).toEqual([
					[ALL_RECORDS, "2", "2"],
					[ALL_RECORDS, "2", "0"],
				]);
				expect(alertIds(page)).toEqual(["F-0004-2026", "F-0003-2026"]);
				expect(page.nextCursor).toMatchObject({
					skip: 2,
					openFdaEnforcementDatasetDate: "2026-12-23",
					openFdaEnforcementRecordCount: 4,
					hasMore: true,
				});
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("finishes a comparison whose last page was full", async () => {
			const records = [
				enforcementRecord("F-0002-2026"),
				enforcementRecord("F-0001-2026"),
			];
			const requests = stubOpenFda(openFdaData(records, "2026-12-16"));
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date("2026-12-18T08:00:00.000Z"));

			try {
				const page = await fetchOpenFdaAlertPage(
					null,
					{ ...comparedCursor, openFdaEnforcementRecordCount: 2, skip: 2 },
					2,
				);

				// The page past the last record is openFDA's 404, which carries no date.
				expect(requests.map(asked)).toEqual([[ALL_RECORDS, "2", "2"]]);
				expect(page.alerts).toEqual([]);
				expect(page.sourceErrors).toEqual([]);
				expect(page.nextCursor).toMatchObject({
					skip: 0,
					openFdaEnforcementDatasetDate: "2026-12-16",
					openFdaEnforcementRecordCount: 2,
					openFdaEnforcementComparedAt: "2026-12-18T08:00:00.000Z",
					hasMore: false,
				});
			} finally {
				vi.unstubAllGlobals();
				vi.useRealTimers();
			}
		});

		it("ends a recall stored under its event number once FDA numbers every record of the event", async () => {
			const storedUnnumberedRecall = (eventId: string) => {
				const normalizedAlert = normalizeOpenFdaAlert({
					event_id: eventId,
					status: "Ongoing",
					product_description: `Example dip from event ${eventId}, UPC 0 12345 67890 5`,
					report_date: "20261111",
				})!;
				return {
					externalAlertId: normalizedAlert.externalAlertId,
					eventId,
					normalizedAlert,
				};
			};
			const eventRecords = [
				enforcementRecord("F-0102-2027", { event_id: "100248" }),
				enforcementRecord("F-0101-2027", { event_id: "100248" }),
				// FDA has numbered one record of this event and not yet the other.
				enforcementRecord("F-0103-2027", { event_id: "100384" }),
				enforcementRecord("", { event_id: "100384" }),
			];
			let eventDataDate = "2026-12-23";
			const requests = stubOpenFda((request) =>
				request.searchParams.get("search")?.startsWith("event_id:")
					? openFdaData(eventRecords, eventDataDate)(request)
					: openFdaData(
							[
								enforcementRecord("F-0413-2026"),
								enforcementRecord("F-0412-2026"),
							],
							"2026-12-23",
						)(request),
			);
			const readUnnumberedRecalls = vi.fn(async () => [
				storedUnnumberedRecall("100248"),
				storedUnnumberedRecall("100384"),
				storedUnnumberedRecall("99833"),
			]);
			const comparePage = (cursor: Record<string, unknown>) =>
				fetchOpenFdaAlertPage(
					null,
					cursor,
					1,
					undefined,
					{},
					{ readUnnumberedRecalls },
				);

			try {
				// Until its last page, a comparison leaves them alone: the numbered records
				// that replace a recall may be on a page it has not stored yet.
				const first = await comparePage(comparedCursor);
				expect(readUnnumberedRecalls).toHaveBeenCalledWith(25);
				expect(requests.map(asked)).toEqual([
					[ALL_RECORDS, "1", "0"],
					[ALL_RECORDS, "1", "0"],
				]);
				expect(alertIds(first)).toEqual(["F-0413-2026"]);
				const second = await comparePage(first.nextCursor);
				expect(alertIds(second)).toEqual(["F-0412-2026"]);
				expect(second.nextCursor).toMatchObject({ skip: 2, hasMore: true });

				const last = await comparePage(second.nextCursor);
				expect(requests.slice(3).map(asked)).toEqual([
					[ALL_RECORDS, "1", "2"],
					['event_id:("100248" OR "100384" OR "99833")', "1000", "0"],
				]);
				// Event 100384 still has a record without a recall number and openFDA no
				// longer lists event 99833, so both of those stored recalls stay open.
				expect(alertIds(last)).toEqual(["event-100248"]);
				expect(last.alerts[0]).toMatchObject({
					rawPayload: {
						eventId: "100248",
						replacedByRecallNumbers: ["F-0101-2027", "F-0102-2027"],
					},
					normalizedAlert: {
						...storedUnnumberedRecall("100248").normalizedAlert,
						status: "Replaced by numbered recall",
						isActive: false,
					},
				});
				expect(last.nextCursor).toMatchObject({ skip: 0, hasMore: false });

				// An answer from newer data names records this comparison never stored.
				eventDataDate = "2026-12-30";
				const beforeNewData = await comparePage(second.nextCursor);
				expect(beforeNewData.alerts).toEqual([]);
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("fails the run, not the enforcement feed, when stored records can't be read", async () => {
			stubOpenFda(
				openFdaData([enforcementRecord("F-0413-2026")], "2026-12-23"),
			);

			try {
				await expect(
					fetchOpenFdaAlertPage(
						null,
						comparedCursor,
						100,
						undefined,
						{},
						{
							readEnforcementContentHashes: async () => {
								throw new Error(
									"Read stored FDA enforcement records: unavailable",
								);
							},
						},
					),
				).rejects.toThrow("Read stored FDA enforcement records");
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("counts every compared record as observed and writes only the changed ones", async () => {
			const terminated = enforcementRecord("F-0412-2026", {
				status: "Terminated",
				termination_date: "20261218",
			});
			const unchanged = enforcementRecord("F-0413-2026");
			stubOpenFda(openFdaData([terminated, unchanged], "2026-12-23"));
			const stored = [
				await storedCopy(enforcementRecord("F-0412-2026")),
				await storedCopy(unchanged),
			];
			const written: string[] = [];
			const savedCursors: unknown[] = [];
			const repository = {
				readSettings: async () => ({
					enabled: true,
					product_batch_size: 5,
					safety_alert_page_size: 100,
				}),
				startRun: async () => "run-1",
				claimSafetyAlertSources: async () => [
					{
						provider_key: "open-fda-food-enforcement",
						cursor_value: comparedCursor,
						last_successful_at: "2026-12-24T08:00:00.000Z",
						claim_token: "claim-1",
					},
				],
				readStoredFdaRecallAnnouncements: async () => [],
				readStoredUnnumberedOpenFdaRecalls: async () => [],
				readStoredOpenFdaEnforcementContentHashes: async (
					externalAlertIds: string[],
				) =>
					stored.filter((record) =>
						externalAlertIds.includes(record.external_alert_id),
					),
				readSafetyMatchCandidates: async () => [],
				recordOfficialSafetyAlert: async (
					_providerKey: string,
					_rawPayload: unknown,
					normalizedAlert: { externalAlertId: string },
				) => {
					written.push(normalizedAlert.externalAlertId);
					return {
						content_changed: true,
						exact_matches_activated: 0,
						probable_matches_queued: 0,
					};
				},
				completeSafetyAlertSource: async (
					_claim: unknown,
					_success: boolean,
					cursor: unknown,
				) => {
					savedCursors.push(cursor);
				},
				claimProductJobs: async () => [],
				claimSourcePolicyDocuments: async () => [],
				finishRun: async () => {},
			};

			try {
				const result = await runCatalogMonitor(
					repository as unknown as CatalogMonitorRepository,
					"cron",
					{},
				);

				expect(written).toEqual(["F-0412-2026"]);
				expect(result.summary).toMatchObject({
					safetyAlertsObserved: 2,
					safetyAlertsChanged: 1,
					errors: [],
				});
				expect(savedCursors).toEqual([
					expect.objectContaining({
						skip: 0,
						openFdaEnforcementDatasetDate: "2026-12-23",
						hasMore: false,
					}),
				]);
			} finally {
				vi.unstubAllGlobals();
			}
		});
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
			fdaAnnouncementParserVersion: 6,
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
					fdaAnnouncementParserVersion: 6,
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

	describe("stored announcements read again after the announcement parser changes", () => {
		const storedAnnouncement = (slug: string) => ({
			external_alert_id: `announcement:${slug}`,
			source_url: `https://www.fda.gov${recallPagePath(slug)}`,
			report_date: "2026-09-01",
			source_updated_at: "2026-09-01T16:00:00+00:00",
		});
		// The stored announcements in id order, as the repository reads them.
		const storedAnnouncementReader = (slugs: string[]) => {
			const rows = slugs
				.map(storedAnnouncement)
				.sort((left, right) =>
					left.external_alert_id.localeCompare(right.external_alert_id),
				);
			return vi.fn(async (after: string | null, limit: number) =>
				rows
					.filter((row) => after === null || row.external_alert_id > after)
					.slice(0, limit),
			);
		};
		const stubFda = (
			pageResponse: (url: string) => Response,
			feed: () => Response = () =>
				new Response(recallFeed([]), { status: 200 }),
		) => {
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
					if (url === FDA_RECALL_FEED_URL) return feed();
					pageRequests.push(url);
					return pageResponse(url);
				}),
			);
			return pageRequests;
		};
		const readIds = (page: Awaited<ReturnType<typeof fetchOpenFdaAlertPage>>) =>
			page.alerts.map(({ normalizedAlert }) => normalizedAlert.externalAlertId);
		const currentCursor = {
			fdaAnnouncementParserVersion: 6,
			fdaAnnouncementCutoffDate: "2026-12-01",
		};

		it("reads every stored announcement again once from its own page", async () => {
			const pageRequests = stubFda(
				() =>
					new Response(
						recallPage(
							{ publishDate: null },
							"<p>Lot code: 30I1626J. Best By: 09/2028. The lot was sold in stores.</p>",
						),
						{ status: 200 },
					),
			);
			const readStoredAnnouncements = storedAnnouncementReader([
				"c-old-food-recall",
				"a-old-food-recall",
				"b-old-food-recall",
			]);

			try {
				// Two pages a run.
				const first = await fetchOpenFdaAlertPage(
					null,
					currentCursor,
					2,
					undefined,
					{},
					{ readAnnouncements: readStoredAnnouncements },
				);
				expect(readIds(first)).toEqual([
					"announcement:a-old-food-recall",
					"announcement:b-old-food-recall",
				]);
				expect(first.alerts[0].normalizedAlert).toMatchObject({
					codeInformation: "Lot 30I1626J. Date code 09/2028",
					// The stored dates stand when the page prints no FDA publish date.
					reportDate: "2026-09-01",
					sourceUpdatedAt: "2026-09-01T16:00:00.000Z",
				});
				expect(first.sourceErrors).toEqual([]);
				expect(first.nextCursor).toMatchObject({
					fdaStoredAnnouncementParserVersion: 6,
					fdaStoredAnnouncementAfter: "announcement:b-old-food-recall",
					fdaStoredAnnouncementsReread: false,
					hasMore: true,
				});

				const second = await fetchOpenFdaAlertPage(
					null,
					first.nextCursor,
					2,
					undefined,
					{},
					{ readAnnouncements: readStoredAnnouncements },
				);
				expect(readIds(second)).toEqual(["announcement:c-old-food-recall"]);
				expect(second.nextCursor).toMatchObject({
					fdaStoredAnnouncementAfter: null,
					fdaStoredAnnouncementsReread: true,
					hasMore: false,
				});

				// Once finished, the store is not read and FDA is not asked again.
				readStoredAnnouncements.mockClear();
				const finished = await fetchOpenFdaAlertPage(
					null,
					second.nextCursor,
					2,
					undefined,
					{},
					{ readAnnouncements: readStoredAnnouncements },
				);
				expect(readStoredAnnouncements).not.toHaveBeenCalled();
				expect(finished.alerts).toEqual([]);
				expect(pageRequests).toHaveLength(3);

				// The next parser version reads them all again.
				const replay = await fetchOpenFdaAlertPage(
					null,
					{ ...finished.nextCursor, fdaStoredAnnouncementParserVersion: 5 },
					2,
					undefined,
					{},
					{ readAnnouncements: readStoredAnnouncements },
				);
				expect(readStoredAnnouncements).toHaveBeenCalledWith(null, 2);
				expect(readIds(replay)).toEqual([
					"announcement:a-old-food-recall",
					"announcement:b-old-food-recall",
				]);
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("keeps a stored announcement whose page can't be read", async () => {
			stubFda((url) =>
				url.endsWith("/a-old-food-recall")
					? new Response("Not Found", { status: 404 })
					: new Response(recallPage(), { status: 200 }),
			);

			try {
				const page = await fetchOpenFdaAlertPage(
					null,
					currentCursor,
					10,
					undefined,
					{},
					{
						readAnnouncements: storedAnnouncementReader([
							"a-old-food-recall",
							"b-old-food-recall",
						]),
					},
				);

				// Nothing is recorded for the unread page, so its announcement stays as stored.
				expect(readIds(page)).toEqual(["announcement:b-old-food-recall"]);
				expect(page.sourceErrors).toEqual([
					{
						source: "fda-stored-announcements",
						code: "provider_unavailable",
						status: 404,
					},
				]);
				expect(page.nextCursor).toMatchObject({
					fdaStoredAnnouncementsReread: true,
				});
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("starts from the same stored announcement when FDA refuses every page", async () => {
			stubFda(() => new Response("Forbidden", { status: 403 }));
			const cursor = {
				...currentCursor,
				fdaStoredAnnouncementParserVersion: 6,
				fdaStoredAnnouncementAfter: "announcement:a-old-food-recall",
				fdaStoredAnnouncementsReread: false,
			};

			try {
				const page = await fetchOpenFdaAlertPage(
					null,
					cursor,
					10,
					undefined,
					{},
					{
						readAnnouncements: storedAnnouncementReader([
							"a-old-food-recall",
							"b-old-food-recall",
							"c-old-food-recall",
						]),
					},
				);

				expect(page.alerts).toEqual([]);
				expect(page.sourceErrors).toEqual([
					{
						source: "fda-stored-announcements",
						code: "access_denied",
						status: 403,
					},
				]);
				expect(page.nextCursor).toMatchObject({
					fdaStoredAnnouncementAfter: "announcement:a-old-food-recall",
					fdaStoredAnnouncementsReread: false,
					hasMore: false,
				});
				// The feed answered, so the refused pages never count against it.
				expect(page.nextCursor.feedLastSuccessfulAt).toHaveProperty(
					"fda-recall-announcements",
				);
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("asks FDA for no stored announcement while FDA refuses the feed", async () => {
			const pageRequests = stubFda(
				() => new Response(recallPage(), { status: 200 }),
				() => new Response("Forbidden", { status: 403 }),
			);
			const cursor = {
				...currentCursor,
				fdaStoredAnnouncementParserVersion: 6,
				fdaStoredAnnouncementAfter: "announcement:a-old-food-recall",
				fdaStoredAnnouncementsReread: false,
			};

			try {
				const page = await fetchOpenFdaAlertPage(
					null,
					cursor,
					10,
					undefined,
					{},
					{
						readAnnouncements: storedAnnouncementReader([
							"a-old-food-recall",
							"b-old-food-recall",
						]),
					},
				);

				expect(pageRequests).toEqual([]);
				expect(page.nextCursor).toMatchObject(cursor);
			} finally {
				vi.unstubAllGlobals();
			}
		});

		it("reads stored announcements only with the pages the feed left and never twice in a run", async () => {
			const pageRequests = stubFda(
				() => new Response(recallPage(), { status: 200 }),
				() =>
					new Response(
						recallFeed([
							{
								slug: "b-old-food-recall",
								pubDate: "Mon, 21 Dec 2026 10:00:00 EST",
							},
						]),
						{ status: 200 },
					),
			);

			try {
				// Three pages a run: the feed reads one, and the stored announcement it
				// already read is skipped.
				const page = await fetchOpenFdaAlertPage(
					null,
					currentCursor,
					3,
					undefined,
					{},
					{
						readAnnouncements: storedAnnouncementReader([
							"a-old-food-recall",
							"b-old-food-recall",
							"c-old-food-recall",
						]),
					},
				);

				expect(pageRequests).toEqual([
					"https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/b-old-food-recall",
					"https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/a-old-food-recall",
				]);
				expect(readIds(page)).toEqual([
					"announcement:b-old-food-recall",
					"announcement:a-old-food-recall",
				]);
				expect(page.nextCursor).toMatchObject({
					fdaStoredAnnouncementAfter: "announcement:b-old-food-recall",
					fdaStoredAnnouncementsReread: false,
					hasMore: true,
				});
			} finally {
				vi.unstubAllGlobals();
			}
		});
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
