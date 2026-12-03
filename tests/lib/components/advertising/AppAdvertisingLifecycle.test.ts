import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("$lib/utils/advertising/googleAdDelivery", () => ({
	requestGoogleDisplayAd: vi.fn(),
	loadGoogleAdvertising: vi.fn(),
}));
import AppAdvertising from "$lib/components/advertising/AppAdvertising/AppAdvertising.svelte";
import {
	ADVERTISING_SESSION_CONTEXT,
	createAdvertisingSession,
} from "$lib/utils/advertising/advertisingSession.svelte";
import {
	loadGoogleAdvertising,
	requestGoogleDisplayAd,
} from "$lib/utils/advertising/googleAdDelivery";
import type { GoogleAdvertisingWindow } from "$lib/utils/advertising/googleAdvertisingConsent";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});
const mount = () => {
	const session = createAdvertisingSession();
	session.update({ mode: "google" }, "account-one", "supported", false);
	Object.assign(session.state, {
		visible: true,
		blocked: false,
		consent: true,
		networkReady: true,
	});
	session.ensureNetwork = vi.fn().mockResolvedValue(undefined);
	const result = render(AppAdvertising, {
		props: { pathname: "/saved", hasContent: true },
		context: new Map([[ADVERTISING_SESSION_CONTEXT, session]]),
	});
	return { session, result };
};
describe("AdSense SDK initialization", () => {
	it("boots the AdSense SDK without Ad Manager-only US controls", async () => {
		const callbackQueue: Array<Record<string, () => void>> = [];
		const usStates = Object.seal({
			getInitialUsStatesOptOutStatus: () => 2,
		});
		const target: GoogleAdvertisingWindow = {
			googlefc: {
				callbackQueue,
				usstatesoptout: usStates,
				getGoogleConsentModeValues: () => ({
					adStoragePurposeConsentStatus: 1,
					adUserDataPurposeConsentStatus: 1,
					adPersonalizationPurposeConsentStatus: 1,
				}),
			},
			__tcfapi: vi.fn((command, _, callback) => {
				if (command === "addEventListener")
					callback({ eventStatus: "tcloaded", listenerId: 3 }, true);
			}),
			__gpp: vi.fn((command, callback) => {
				if (command === "addEventListener")
					callback({ eventName: "listenerRegistered", listenerId: 7 }, true);
			}),
		};
		vi.stubGlobal("window", target);
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ eligibility: "supported" })),
				),
		);
		vi.mocked(loadGoogleAdvertising).mockResolvedValue(undefined);
		const session = createAdvertisingSession();
		session.update({ mode: "google" }, "account-one", "supported", false);
		Object.assign(session.state, {
			visible: true,
			blocked: false,
			surfaceAllowed: true,
		});

		await session.ensureNetwork();

		expect(fetch).toHaveBeenCalledOnce();
		expect(fetch).toHaveBeenCalledWith("/api/advertising/access", {
			cache: "no-store",
			signal: expect.any(AbortSignal),
		});
		expect(loadGoogleAdvertising).toHaveBeenCalledOnce();
		expect(
			vi.mocked(loadGoogleAdvertising).mock.calls[0]?.[0] === document,
		).toBe(true);
		expect(Object.keys(usStates)).toEqual(["getInitialUsStatesOptOutStatus"]);
		expect(session.state.networkReady).toBe(true);
		expect(session.state.consent).toBe(false);
		const fire = (key: string) => {
			for (const entry of callbackQueue) entry[key]?.();
		};
		fire("CONSENT_API_READY");
		expect(target.__tcfapi).toHaveBeenCalledWith(
			"addEventListener",
			0,
			expect.any(Function),
		);
		expect(session.state.consent).toBe(false);
		fire("CONSENT_MODE_DATA_READY");
		expect(session.state.consent).toBe(false);
		fire("INITIAL_US_STATES_OPT_OUT_DATA_READY");
		expect(session.state.consent).toBe(true);
	});
});
describe("placement request ownership", () => {
	it("keeps one live request and tears it down when a route becomes ineligible", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ eligibility: "supported" })),
				),
		);
		const stop = vi.fn();
		vi.mocked(requestGoogleDisplayAd).mockReturnValue(stop);
		const { result } = mount();
		await waitFor(() => expect(requestGoogleDisplayAd).toHaveBeenCalledOnce());
		await result.rerender({ pathname: "/saved/sort", hasContent: true });
		await waitFor(() => expect(stop).toHaveBeenCalledOnce());
		expect(fetch).toHaveBeenCalledOnce();
	});
	it("does not deliver a late response into a different account", async () => {
		let complete!: (response: Response) => void;
		vi.stubGlobal(
			"fetch",
			vi.fn(
				() =>
					new Promise<Response>((resolve) => {
						complete = resolve;
					}),
			),
		);
		const { session } = mount();
		await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
		session.update({ mode: "google" }, "account-two", "ad-free", false);
		complete(new Response(JSON.stringify({ eligibility: "supported" })));
		await waitFor(() => expect(session.state.eligibility).toBe("ad-free"));
		expect(requestGoogleDisplayAd).not.toHaveBeenCalled();
	});
	it("suppresses a slot when the final server check changes to ad-free", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ eligibility: "ad-free" })),
				),
		);
		const { session } = mount();
		await waitFor(() => expect(session.state.eligibility).toBe("ad-free"));
		expect(requestGoogleDisplayAd).not.toHaveBeenCalled();
	});
});
