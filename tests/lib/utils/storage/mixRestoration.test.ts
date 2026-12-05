import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CloudDataContext } from "$lib/utils/storage/supabase/shared";

const client = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("$lib/supabase/client", () => ({
	getSupabaseBrowserClient: () => null,
}));

import {
	readCloudMixRestoreState,
	restoreCloudMixState,
} from "$lib/utils/storage/supabase/mixRestoration";
import { readCloudMixPreferences } from "$lib/utils/storage/supabase/mixPreferences";

const token = "a".repeat(64);
const snapshot = () => ({
	userId: "user-1",
	stateToken: token,
	mixState: { version: 1, selectedFoodIds: [1] },
	nutrientGoals: [
		{
			nutrientId: 1008,
			goalType: "exact",
			targetAmount: 0,
			upperAmount: null,
			toleranceRatio: 0.1,
			importanceWeight: 1,
			sortOrder: 1,
		},
	],
	goalBasis: "per_mix",
	hasGoalConfiguration: true,
	goalTemplateCustomized: true,
	sourceGoalTemplateVersionId: null,
	sourceUserGoalTemplateId: null,
	sectionOrder: [],
	sectionDisclosureState: {},
});
const context = (isCurrent = () => true): CloudDataContext => ({
	userId: "user-1",
	isCurrent,
	supabase: client as unknown as CloudDataContext["supabase"],
});
const replacement = {
	mixState: { version: 1, selectedFoodIds: [2] },
	nutrientGoals: {},
	goalBasis: "per_mix" as const,
};

describe("atomic Mix restore transport", () => {
	beforeEach(() => vi.resetAllMocks());

	it("reads one owner-checked snapshot and retains a real zero target", async () => {
		client.rpc.mockResolvedValue({ data: snapshot(), error: null });
		const state = await readCloudMixRestoreState(context());
		expect(client.rpc).toHaveBeenCalledExactlyOnceWith(
			"read_mix_restore_state",
		);
		expect(state).toMatchObject({
			stateToken: token,
			mixState: snapshot().mixState,
			nutrientGoals: { 1008: { targetAmount: 0 } },
		});
		expect(client.from).not.toHaveBeenCalled();
	});

	it.each([
		{ ...snapshot(), userId: "user-2" },
		{ ...snapshot(), stateToken: null },
		{ ...snapshot(), stateToken: "malformed" },
		{ ...snapshot(), mixState: [] },
		{ ...snapshot(), nutrientGoals: null },
		{ ...snapshot(), goalBasis: "invalid" },
		{ ...snapshot(), sectionDisclosureState: { goals: "yes" } },
	])("rejects an owner mismatch or unusable snapshot %#", async (data) => {
		client.rpc.mockResolvedValue({ data, error: null });
		await expect(readCloudMixRestoreState(context())).resolves.toBeNull();
	});

	it("fails closed if the expansion RPC is unavailable", async () => {
		client.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
		await expect(readCloudMixRestoreState(context())).resolves.toBeNull();
		expect(client.from).not.toHaveBeenCalled();
	});

	it("rejects a late snapshot after the captured account is no longer current", async () => {
		let current = true;
		client.rpc.mockImplementation(async () => {
			current = false;
			return { data: snapshot(), error: null };
		});
		await expect(
			readCloudMixRestoreState(context(() => current)),
		).resolves.toBeNull();
	});

	it("uses the exact precondition in one write without a hidden read", async () => {
		client.rpc.mockResolvedValue({ data: true, error: null });
		await expect(
			restoreCloudMixState(replacement, token, context()),
		).resolves.toBe(true);
		expect(client.rpc).toHaveBeenCalledExactlyOnceWith("restore_mix_state", {
			p_mix_state: replacement.mixState,
			p_goals: [],
			p_goal_basis: "per_mix",
			p_expected_state_token: token,
		});
	});

	it("treats a refused stale precondition as an unfinished restore", async () => {
		client.rpc.mockResolvedValue({ data: false, error: null });
		await expect(
			restoreCloudMixState(replacement, token, context()),
		).resolves.toBe(false);
		expect(client.rpc).toHaveBeenCalledOnce();
		expect(client.from).not.toHaveBeenCalled();
	});

	it.each(["40001", "22023", "PGRST202"])(
		"does not use the old writers after %s",
		async (code) => {
			client.rpc.mockResolvedValue({ data: null, error: { code } });
			await expect(
				restoreCloudMixState(replacement, token, context()),
			).resolves.toBe(false);
			expect(client.rpc).toHaveBeenCalledOnce();
			expect(client.from).not.toHaveBeenCalled();
		},
	);

	it("does not start an unconfirmed or cancelled write", async () => {
		await expect(
			restoreCloudMixState(replacement, "", context()),
		).resolves.toBe(false);
		await expect(
			restoreCloudMixState(
				replacement,
				token,
				context(() => false),
			),
		).resolves.toBe(false);
		expect(client.rpc).not.toHaveBeenCalled();
	});

	it("does not accept an old account's successful late response", async () => {
		let current = true;
		client.rpc.mockImplementation(async () => {
			current = false;
			return { data: true, error: null };
		});
		await expect(
			restoreCloudMixState(
				replacement,
				token,
				context(() => current),
			),
		).resolves.toBe(false);
	});

	it("normal preference reads reuse the coherent state without exposing its token", async () => {
		client.rpc.mockResolvedValue({ data: snapshot(), error: null });
		const query = {
			select: vi.fn(),
			eq: vi.fn(),
			order: vi.fn().mockResolvedValue({ data: [], error: null }),
		};
		query.select.mockReturnValue(query);
		query.eq.mockReturnValue(query);
		client.from.mockReturnValue(query);
		const prefs = await readCloudMixPreferences(context());
		expect(prefs).toMatchObject({
			mixState: snapshot().mixState,
			nutrientGoals: { 1008: { targetAmount: 0 } },
			userGoalTemplates: [],
		});
		expect(prefs).not.toHaveProperty("stateToken");
		expect(prefs).not.toHaveProperty("userId");
		expect(client.rpc).toHaveBeenCalledExactlyOnceWith(
			"read_mix_restore_state",
		);
		expect(client.from).toHaveBeenCalledExactlyOnceWith(
			"user_mix_goal_templates",
		);
	});
});
