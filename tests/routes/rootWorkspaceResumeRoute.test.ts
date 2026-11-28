import { describe, expect, it, vi } from "vitest";
import { load } from "../../src/routes/+page.server";
import { serializeLastWorkspaceRoute } from "$lib/utils/navigation/lastWorkspaceRoute";
const userId = "14600000-0000-4000-8000-000000000001";
const event = (
	path: string,
	previous?: string,
	account: string | null = userId,
) => ({
	url: new URL(path, "https://blendcalc.food"),
	locals: {
		getVerifiedUser: vi
			.fn()
			.mockResolvedValue(account ? { id: account } : null),
	},
	cookies: { get: vi.fn(() => previous) },
});

describe("root workspace resume", () => {
	it("defaults signed-in visitors to Mix", async () => {
		await expect(load(event("/") as never)).rejects.toMatchObject({
			status: 303,
			location: "/mix",
		});
	});
	it("resumes the current account's last primary workspace", async () => {
		await expect(
			load(event("/", serializeLastWorkspaceRoute(userId, "/saved")!) as never),
		).rejects.toMatchObject({ status: 303, location: "/saved" });
	});
	it("never resumes a different account's workspace", async () => {
		await expect(
			load(
				event(
					"/",
					serializeLastWorkspaceRoute(
						"14600000-0000-4000-8000-000000000002",
						"/profile",
					)!,
				) as never,
			),
		).rejects.toMatchObject({ location: "/mix" });
	});
	it("preserves explicit safe guest Save handoff over the prior workspace", async () => {
		await expect(
			load(
				event(
					"/?next=%2Fmix%2Fsave",
					serializeLastWorkspaceRoute(userId, "/saved")!,
				) as never,
			),
		).rejects.toMatchObject({ location: "/mix/save" });
	});
	it.each(["//attacker.example", "/\\attacker.example", "/"])(
		"rejects unsafe or looping next %s",
		async (next) => {
			await expect(
				load(event("/?next=" + encodeURIComponent(next)) as never),
			).rejects.toMatchObject({ location: "/mix" });
		},
	);
	it("offers guests the working calculator as their default destination", async () => {
		await expect(load(event("/", undefined, null) as never)).resolves.toEqual({
			next: "/mix",
		});
	});
});
