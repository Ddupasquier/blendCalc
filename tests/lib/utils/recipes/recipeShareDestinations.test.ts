import { describe, expect, it } from "vitest";
import {
	getRecipeShareDestinations,
	getRecipeShareMessage,
} from "$lib/utils/recipes/recipeShareDestinations";

const url = "https://www.blendcalc.food/r/AbCdEf1234";
const title = "Berry & Oat Smoothie";

const byId = (includeMessenger = false) =>
	new Map(
		getRecipeShareDestinations({ url, title, includeMessenger }).map(
			(destination) => [destination.id, destination],
		),
	);

describe("recipe share destinations", () => {
	it("offers every requested destination in a stable order", () => {
		expect(
			getRecipeShareDestinations({ url, title, includeMessenger: true }).map(
				(destination) => destination.label,
			),
		).toEqual([
			"Text message",
			"Email",
			"WhatsApp",
			"Facebook",
			"Messenger",
			"X",
			"Threads",
			"Bluesky",
			"Reddit",
			"Pinterest",
			"LinkedIn",
			"Telegram",
		]);
	});

	it("prefills each destination with the recipe name and its link", () => {
		for (const destination of byId(true).values()) {
			const decoded = decodeURIComponent(destination.href.replaceAll("+", " "));
			expect(decoded, destination.id).toContain(url);
			if (!["facebook", "linkedin", "messenger"].includes(destination.id)) {
				expect(decoded, destination.id).toContain(title);
			}
		}
	});

	it("keeps the name's ampersand inside its parameter", () => {
		const reddit = new URL(byId().get("reddit")!.href);
		expect(reddit.searchParams.get("title")).toBe(title);
		expect(reddit.searchParams.get("url")).toBe(url);
		const whatsapp = new URL(byId().get("whatsapp")!.href);
		expect(whatsapp.searchParams.get("text")).toBe(
			getRecipeShareMessage(title, url),
		);
	});

	it("writes message and mail links that phone and mail apps read", () => {
		const destinations = byId();
		expect(destinations.get("text")!.href).toBe(
			`sms:?&body=${encodeURIComponent(`${title} on blendCalc: ${url}`)}`,
		);
		const email = destinations.get("email")!.href;
		expect(email.startsWith("mailto:?subject=")).toBe(true);
		expect(email).not.toContain("+");
		expect(decodeURIComponent(email)).toContain(
			`subject=${title} on blendCalc`,
		);
		expect(destinations.get("text")!.opensInNewTab).toBe(false);
		expect(destinations.get("email")!.opensInNewTab).toBe(false);
		expect(destinations.get("x")!.opensInNewTab).toBe(true);
	});

	it("offers Messenger only where its app link can open", () => {
		expect(byId(false).has("messenger")).toBe(false);
		const messenger = byId(true).get("messenger")!;
		expect(messenger.href.startsWith("fb-messenger://share/?link=")).toBe(true);
		expect(messenger.opensInNewTab).toBe(false);
	});

	it("sends web destinations only to their HTTPS share pages", () => {
		for (const destination of byId().values()) {
			if (destination.id === "text" || destination.id === "email") continue;
			expect(new URL(destination.href).protocol, destination.id).toBe("https:");
		}
	});
});
