import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	findLocalLeftovers,
	formatLeftoverReport,
	leftoverExitCode,
	removeLocalLeftovers,
	ticketIdsInName,
} from "../../scripts/lib/environment/local_leftovers.mjs";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 5, 12);
const temporaryDirectories = [];

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		for (const entry of walk(directory))
			if (fs.lstatSync(entry).isDirectory()) fs.chmodSync(entry, 0o700);
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

function* walk(root) {
	yield root;
	const stat = fs.lstatSync(root);
	if (!stat.isDirectory()) return;
	for (const name of fs.readdirSync(root)) yield* walk(path.join(root, name));
}

const write = (file, text = "x") => {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, text);
};

/** Give an entry and everything inside it the same age. */
const age = (target, milliseconds) => {
	const time = new Date(NOW - milliseconds);
	const entries = [...walk(target)].reverse();
	for (const entry of entries) fs.utimesSync(entry, time, time);
};

const makeFixture = () => {
	const development = fs.mkdtempSync(
		path.join(os.tmpdir(), "blendcalc-leftovers-"),
	);
	temporaryDirectories.push(development);
	const root = path.join(development, "blendCalc");
	write(
		path.join(root, "supabase", "config.toml"),
		'# project_id = "commented-out"\nproject_id = "blendcalc"\n',
	);
	write(
		path.join(root, "infrastructure/blendCalcAPI/supabase/config.toml"),
		'project_id = "blendCalcAPI"\n',
	);
	write(
		path.join(
			root,
			"infrastructure/rehearsal/publication/rehearsal.config.mjs",
		),
		'export default { target: { projectId: "blendcalc-rehearsal-native-publication" } };\n',
	);
	write(
		path.join(root, "rehearsal.config.mjs"),
		'export default { target: { projectId: "blendcalc-rehearsal-native" } };\n',
	);
	write(
		path.join(root, "docs/workspace/project/project-items.json"),
		JSON.stringify({
			items: [
				{ "task ID": "DEV-157", status: "Done" },
				{ "task ID": "DEV-124", status: "Blocked" },
				{ "task ID": "DEV-130", status: "Done" },
				{ "task ID": "DEV-130-002", status: "Done" },
				{ "task ID": "DEV-200", status: "In Progress" },
				{ "task ID": "DEV-090", status: "Ready", archived: true },
			],
		}),
	);
	return { development, root };
};

/** A fake Docker CLI; `volumes` maps names to Supabase project labels. */
const dockerRunner = ({
	volumes = {},
	mounted = [],
	available = true,
	refuse = [],
} = {}) => {
	const calls = [];
	const run = (command, args) => {
		calls.push([command, ...args].join(" "));
		if (!available)
			return { ok: false, stdout: "", stderr: "Cannot connect to Docker" };
		const [group, action] = args;
		if (group === "volume" && action === "ls")
			return {
				ok: true,
				stdout: Object.entries(volumes)
					.map(([name, label]) => `${name}\t${label}`)
					.join("\n"),
				stderr: "",
			};
		if (group === "ps")
			return { ok: true, stdout: `${mounted.join(",")}\n`, stderr: "" };
		if (group === "volume" && action === "inspect")
			return {
				ok: true,
				stdout: args
					.slice(4)
					.map((name) => `${name}\t2026-10-15T22:58:00Z`)
					.join("\n"),
				stderr: "",
			};
		if (group === "system")
			return {
				ok: true,
				stdout: `VOLUME NAME LINKS SIZE\n${Object.keys(volumes)
					.map((name) => `${name} 0 1.5MB`)
					.join("\n")}\n\n`,
				stderr: "",
			};
		if (group === "volume" && action === "rm")
			return refuse.includes(args[2])
				? { ok: false, stdout: "", stderr: "volume is in use\n" }
				: { ok: true, stdout: args[2], stderr: "" };
		throw new Error(`Unexpected docker call: ${args.join(" ")}`);
	};
	return { run, calls };
};

const find = (root, runner, options = {}) =>
	findLocalLeftovers({
		checkoutRoot: root,
		canonicalRoot: root,
		worktreeRoots: [root],
		runCommand: runner.run,
		now: NOW,
		...options,
	});

const backups = (development) =>
	path.join(development, ".local-data/blendCalc/backups");

const targets = (report) =>
	report.items.map((item) =>
		item.kind === "volume"
			? item.target
			: path.relative(path.dirname(item.parent), item.target),
	);

describe("local Supabase leftovers", () => {
	it("selects only stale BlendCalc volumes that no container uses", () => {
		const { root } = makeFixture();
		const runner = dockerRunner({
			volumes: {
				supabase_db_blendcalc: "blendcalc",
				supabase_db_blendCalcAPI: "blendCalcAPI",
				"supabase_db_blendcalc-rehearsal-native": "",
				"supabase_db_blendcalc-dev170": "blendcalc-dev170",
				"supabase_storage_blendcalc-dev170": "",
				"supabase_edge_runtime_blendcalc-dev171": "",
				"supabase_db_blendcalc-dev172": "blendcalc-dev172",
				"supabase_storage_blendcalc-dev172": "blendcalc-dev172",
				"supabase_db_rehearsal-test-lab": "rehearsal-test-lab",
				"supabase_db_rtl-98c57586fb-supabase-rehearsal": "",
				"rtl-0123456789": "",
				"supabase_db_other-name": "blendcalc-dev173",
			},
			mounted: ["supabase_db_blendcalc-dev172", "/some/bind/path"],
		});
		const report = find(root, runner);
		expect(report.items.filter((item) => item.kind === "volume")).toEqual([
			expect.objectContaining({
				target: "supabase_db_blendcalc-dev170",
				projectId: "blendcalc-dev170",
				bytes: 1_500_000,
				ageDays: 50,
			}),
			expect.objectContaining({
				target: "supabase_storage_blendcalc-dev170",
				projectId: "blendcalc-dev170",
			}),
			expect.objectContaining({
				target: "supabase_edge_runtime_blendcalc-dev171",
				projectId: "blendcalc-dev171",
			}),
			expect.objectContaining({
				target: "supabase_db_other-name",
				projectId: "blendcalc-dev173",
			}),
		]);
		expect(report.dockerAvailable).toBe(true);
	});

	it("skips Docker with a note when it is unavailable", () => {
		const { root } = makeFixture();
		fs.mkdirSync(path.join(root, ".cache/local-supabase/blendcalc-dev170"), {
			recursive: true,
		});
		const report = find(root, dockerRunner({ available: false }));
		expect(report.dockerAvailable).toBe(false);
		expect(report.notes.join(" ")).toContain("Docker is unavailable");
		expect(targets(report)).toEqual(["local-supabase/blendcalc-dev170"]);
	});

	it("keeps workdirs for current, worktree and running projects", () => {
		const { development, root } = makeFixture();
		const worktree = path.join(development, "feature-checkout");
		write(
			path.join(worktree, "supabase", "config.toml"),
			'project_id = "blendcalc-dev180"\n',
		);
		for (const name of [
			"blendcalc",
			"blendCalcAPI",
			"blendcalc-dev180",
			"blendcalc-dev181",
			"blendcalc-dev182",
		])
			fs.mkdirSync(path.join(root, ".cache/local-supabase", name), {
				recursive: true,
			});
		const runner = dockerRunner({
			volumes: { "supabase_db_blendcalc-dev181": "blendcalc-dev181" },
			mounted: ["supabase_db_blendcalc-dev181"],
		});
		const report = find(root, runner, { worktreeRoots: [root, worktree] });
		expect(targets(report)).toEqual(["local-supabase/blendcalc-dev182"]);
	});
});

describe("old output and temporary files", () => {
	it("applies the one-day and seven-day limits at their boundaries", () => {
		const { root } = makeFixture();
		write(path.join(root, "test-results/DEV-146/trace.zip"));
		write(path.join(root, "test-results/fresh-run/trace.zip"));
		write(path.join(root, "test-results/at-limit.json"));
		write(path.join(root, "test-results/mixed/old.png"));
		write(path.join(root, "test-results/affected-test-selection.json"));
		write(path.join(root, "test-results/playwright-slow-tests.json"));
		write(path.join(root, "playwright-report/index.html"));
		write(path.join(root, ".vercel/output/config.json"));
		write(path.join(root, ".vercel/project.json"));
		write(path.join(root, ".vercel/README.txt"));
		write(path.join(root, ".cache/tmp/old-scratch/file.txt"));
		write(path.join(root, ".cache/tmp/week-old.json"));
		write(path.join(root, ".cache/tmp/transform-cache/new.js"));
		age(path.join(root, "test-results/DEV-146"), 40 * DAY);
		age(path.join(root, "test-results/fresh-run"), DAY - 1000);
		age(path.join(root, "test-results/at-limit.json"), DAY);
		age(path.join(root, "test-results/mixed"), 30 * DAY);
		age(path.join(root, "test-results/mixed/old.png"), 30 * DAY);
		write(path.join(root, "test-results/mixed/new.png"));
		age(path.join(root, "test-results/mixed/new.png"), 1000);
		age(path.join(root, "test-results/affected-test-selection.json"), 90 * DAY);
		age(path.join(root, "test-results/playwright-slow-tests.json"), 90 * DAY);
		age(path.join(root, "playwright-report"), 2 * DAY);
		age(path.join(root, ".vercel"), 3 * DAY);
		age(path.join(root, ".cache/tmp/old-scratch"), 8 * DAY);
		age(path.join(root, ".cache/tmp/week-old.json"), 7 * DAY - 1000);
		age(path.join(root, ".cache/tmp/transform-cache"), 60 * DAY);
		write(path.join(root, ".cache/tmp/transform-cache/fresh.js"));
		age(path.join(root, ".cache/tmp/transform-cache/fresh.js"), 1000);

		for (const measureSize of [true, false]) {
			const report = find(root, dockerRunner(), { measureSize });
			expect(targets(report).sort()).toEqual(
				[
					"blendCalc/playwright-report",
					".vercel/output",
					"test-results/DEV-146",
					"test-results/at-limit.json",
					"tmp/old-scratch",
				].sort(),
			);
		}
	});

	it("never follows a symlinked entry", () => {
		const { development, root } = makeFixture();
		const outside = path.join(development, "outside");
		write(path.join(outside, "keep.txt"));
		fs.mkdirSync(path.join(root, "test-results"), { recursive: true });
		fs.symlinkSync(outside, path.join(root, "test-results/linked"));
		age(outside, 30 * DAY);
		const report = find(root, dockerRunner());
		expect(targets(report)).toEqual([]);
		expect(report.notes.join(" ")).toContain("Skipped symlink");
	});
});

describe("task backups", () => {
	it("selects Done-ticket and old untagged backups only", () => {
		const { development, root } = makeFixture();
		const base = backups(development);
		for (const name of [
			"20261201T101500Z",
			"2026-12-03-DEV-157-qa",
			"2026-12-03-adsense-DEV-124",
			"2026-12-04-DEV-130-002-and-DEV-200",
			"2026-12-02-DEV-130-002-review",
			"2026-11-26",
			"2026-12-05-fresh-notes",
			"2026-12-01-DEV-090-archived",
		])
			write(path.join(base, name, "manifest.json"));
		age(base, 30 * DAY);
		write(path.join(base, "2026-12-05-fresh-notes/today.txt"));
		age(path.join(base, "2026-12-05-fresh-notes/today.txt"), 1000);
		const report = find(root, dockerRunner());
		expect(targets(report).sort()).toEqual(
			[
				"backups/2026-11-26",
				"backups/2026-12-01-DEV-090-archived",
				"backups/2026-12-02-DEV-130-002-review",
				"backups/2026-12-03-DEV-157-qa",
			].sort(),
		);
		expect(
			report.items.find((item) => item.target.endsWith("DEV-157-qa")).reason,
		).toBe("DEV-157 is Done");
	});

	it("falls back to age when the Project mirror is missing", () => {
		const { development, root } = makeFixture();
		fs.rmSync(path.join(root, "docs"), { recursive: true });
		const base = backups(development);
		write(path.join(base, "2026-12-03-DEV-124-open/manifest.json"));
		age(base, 30 * DAY);
		const report = find(root, dockerRunner());
		expect(targets(report)).toEqual(["backups/2026-12-03-DEV-124-open"]);
		expect(report.notes.join(" ")).toContain("Project mirror is unavailable");
	});

	it("matches ticket IDs on boundaries", () => {
		const statuses = new Map([
			["DEV-15", "Done"],
			["DEV-157", "Done"],
			["DEV-130-002", "Done"],
			["DEV-130", "Done"],
		]);
		expect(ticketIdsInName("2026-12-03-DEV-157-159-review", statuses)).toEqual([
			"DEV-157",
		]);
		expect(ticketIdsInName("x-DEV-130-002-y", statuses).sort()).toEqual([
			"DEV-130",
			"DEV-130-002",
		]);
		expect(ticketIdsInName("XDEV-157", statuses)).toEqual([]);
	});
});

describe("removal and reporting", () => {
	it("removes listed leftovers, including read-only snapshot copies", () => {
		const { development, root } = makeFixture();
		const base = backups(development);
		const snapshot = path.join(
			base,
			"2026-12-03-DEV-157-qa/files/generations/one",
		);
		write(path.join(snapshot, "data.ndjson"));
		fs.chmodSync(snapshot, 0o500);
		write(
			path.join(root, ".cache/local-supabase/blendcalc-dev170/config.toml"),
		);
		write(
			path.join(root, ".cache/local-supabase/blendcalc-dev171/config.toml"),
		);
		age(base, 30 * DAY);
		const runner = dockerRunner({
			volumes: {
				"supabase_db_blendcalc-dev170": "blendcalc-dev170",
				"supabase_db_blendcalc-dev171": "blendcalc-dev171",
			},
			refuse: ["supabase_db_blendcalc-dev171"],
		});
		const report = find(root, runner);
		const results = removeLocalLeftovers(report.items, {
			runCommand: runner.run,
		});
		const outcome = Object.fromEntries(
			results.map((result) => [path.basename(result.item.target), result]),
		);
		expect(outcome["supabase_db_blendcalc-dev170"].removed).toBe(true);
		expect(outcome["supabase_db_blendcalc-dev171"]).toMatchObject({
			removed: false,
			detail: "volume is in use",
		});
		expect(outcome["blendcalc-dev171"]).toMatchObject({ removed: false });
		expect(
			fs.existsSync(path.join(root, ".cache/local-supabase/blendcalc-dev171")),
		).toBe(true);
		expect(
			fs.existsSync(path.join(root, ".cache/local-supabase/blendcalc-dev170")),
		).toBe(false);
		expect(fs.existsSync(path.join(base, "2026-12-03-DEV-157-qa"))).toBe(false);
		expect(runner.calls).toContain(
			"docker volume rm supabase_db_blendcalc-dev170",
		);
		expect(leftoverExitCode("write", report, results)).toBe(1);
	});

	it("refuses a target replaced by a symlink or outside its parent", () => {
		const { development, root } = makeFixture();
		const outside = path.join(development, "outside");
		write(path.join(outside, "keep.txt"));
		write(path.join(root, "test-results/old/trace.zip"));
		age(path.join(root, "test-results/old"), 3 * DAY);
		const report = find(root, dockerRunner());
		fs.rmSync(path.join(root, "test-results/old"), { recursive: true });
		fs.symlinkSync(outside, path.join(root, "test-results/old"));
		const moved = {
			...report.items[0],
			target: outside,
		};
		const results = removeLocalLeftovers([report.items[0], moved]);
		expect(results.map((result) => result.detail)).toEqual([
			"refused a symlink",
			"refused an unexpected location",
		]);
		expect(fs.existsSync(path.join(outside, "keep.txt"))).toBe(true);
	});

	it("reports and exits according to the check contract", () => {
		const { root } = makeFixture();
		const clean = find(root, dockerRunner());
		expect(clean.items).toEqual([]);
		expect(leftoverExitCode("check", clean)).toBe(0);
		expect(formatLeftoverReport(clean, { mode: "check" })).toContain(
			"No leftovers found.",
		);
		write(path.join(root, "test-results/old.json"));
		age(path.join(root, "test-results/old.json"), 2 * DAY);
		const dirty = find(root, dockerRunner(), { measureSize: false });
		expect(leftoverExitCode("check", dirty)).toBe(1);
		expect(leftoverExitCode("preview", dirty)).toBe(0);
		const text = formatLeftoverReport(dirty, { mode: "check" });
		expect(text).toContain("test-results/old.json");
		expect(text).toContain("npm run cleanup -- --write");
		expect(text).toContain("global handoff check");
	});
});
