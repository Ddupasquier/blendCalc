/**
 * Purpose: Find and remove BlendCalc's local leftovers: Docker volumes and
 * `.cache/local-supabase` workdirs of local Supabase projects that no current
 * configuration uses, old test and build output, old temporary files and finished
 * task backups. Git worktrees, branches, Docker images and anonymous volumes belong to
 * the global handoff check; Rehearsal runtimes and snapshots belong to
 * `npx rehearsal cleanup`.
 * Do not run directly; `npm run cleanup` and `npm run cleanup:check` own execution.
 */

import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	lstatSync,
	readFileSync,
	readdirSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

const DAY_MS = 24 * 60 * 60 * 1000;
export const OUTPUT_MAX_AGE_MS = DAY_MS;
export const TEMPORARY_MAX_AGE_MS = 7 * DAY_MS;
export const UNTAGGED_BACKUP_MAX_AGE_MS = 7 * DAY_MS;
const MEASURE_ENTRY_LIMIT = 50_000;

/** Files the verification tooling reads between runs; they are never leftovers. */
export const RETAINED_TEST_RESULT_FILES = Object.freeze([
	"affected-test-selection.json",
	"playwright-slow-tests.json",
]);
const VERCEL_BUILD_OUTPUT = Object.freeze(["output", "node", "static-build"]);
const PROTECTED_BACKUP_NAME = /^\d{8}T\d{6}Z$/u;
const SUPABASE_VOLUME_NAME = /^supabase_(edge_runtime|[a-z]+)_(.+)$/u;
const PROJECT_ID_LINE =
	/^project_id\s*=\s*"([A-Za-z0-9][A-Za-z0-9_-]{0,62})"\s*$/mu;
const REHEARSAL_PROJECT_ID =
	/\bprojectId:\s*"([A-Za-z0-9][A-Za-z0-9_-]{0,62})"/gu;
const SUPABASE_PROJECT_LABEL = "com.supabase.cli.project";

/** BlendCalc's local Supabase project IDs all start with `blendcalc`. */
export const isBlendCalcProjectId = (projectId) =>
	/^blendcalc/iu.test(projectId);

const readText = (path) => {
	try {
		const stat = lstatSync(path);
		if (!stat.isFile() || stat.size > 1024 * 1024) return null;
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
};

const listDirectoryNames = (path) => {
	try {
		return readdirSync(path, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
	} catch {
		return [];
	}
};

/** Read every project ID the given checkouts currently configure. */
export const readCurrentProjectIds = (checkoutRoots) => {
	const ids = new Set();
	for (const root of checkoutRoots) {
		const rehearsalRoot = join(root, "infrastructure", "rehearsal");
		const configFiles = [
			join(root, "supabase", "config.toml"),
			join(root, "infrastructure", "blendCalcAPI", "supabase", "config.toml"),
			...listDirectoryNames(rehearsalRoot).map((name) =>
				join(rehearsalRoot, name, "supabase", "config.toml"),
			),
		];
		for (const file of configFiles) {
			const projectId = readText(file)?.match(PROJECT_ID_LINE)?.[1];
			if (projectId) ids.add(projectId);
		}
		const rehearsalConfigs = [
			join(root, "rehearsal.config.mjs"),
			...listDirectoryNames(rehearsalRoot).map((name) =>
				join(rehearsalRoot, name, "rehearsal.config.mjs"),
			),
		];
		for (const file of rehearsalConfigs) {
			for (const match of (readText(file) ?? "").matchAll(REHEARSAL_PROJECT_ID))
				ids.add(match[1]);
		}
	}
	return ids;
};

/** Read ticket statuses from the generated Project mirror, when it exists. */
export const readTicketStatuses = (projectItemsPath) => {
	const text = readText(projectItemsPath);
	if (!text) return null;
	try {
		const parsed = JSON.parse(text);
		const items = Array.isArray(parsed) ? parsed : (parsed.items ?? []);
		const statuses = new Map();
		for (const item of items) {
			const taskId = item?.["task ID"];
			if (typeof taskId === "string" && taskId)
				statuses.set(taskId, item.archived ? "Done" : item.status);
		}
		return statuses;
	} catch {
		return null;
	}
};

const escapeRegularExpression = (value) =>
	value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Known ticket IDs named in a folder name, such as `2026-12-03-DEV-157-qa`. */
export const ticketIdsInName = (name, statuses) =>
	[...statuses.keys()].filter((taskId) =>
		new RegExp(
			`(?<![A-Za-z0-9])${escapeRegularExpression(taskId)}(?![0-9])`,
			"u",
		).test(name),
	);

/**
 * Walk an entry without following symlinks. With `cutoffMs`, stop as soon as anything
 * newer than the cutoff appears, because the entry is then still recent.
 */
const measureEntry = (path, { measureSize, cutoffMs = null }) => {
	let bytes = 0;
	let newestMs = 0;
	let count = 0;
	const stack = [path];
	while (stack.length) {
		const current = stack.pop();
		let stat;
		try {
			stat = lstatSync(current);
		} catch {
			continue;
		}
		count += 1;
		if (count > MEASURE_ENTRY_LIMIT)
			return {
				bytes: measureSize ? bytes : null,
				newestMs,
				capped: true,
				recent: cutoffMs !== null && newestMs > cutoffMs,
			};
		newestMs = Math.max(newestMs, stat.mtimeMs);
		if (cutoffMs !== null && stat.mtimeMs > cutoffMs && !measureSize)
			return { bytes: null, newestMs, capped: false, recent: true };
		if (stat.isDirectory()) {
			let names;
			try {
				names = readdirSync(current);
			} catch {
				names = [];
			}
			for (const name of names) stack.push(join(current, name));
		} else if (stat.isFile()) bytes += stat.size;
	}
	return {
		bytes: measureSize ? bytes : null,
		newestMs,
		capped: false,
		recent: cutoffMs !== null && newestMs > cutoffMs,
	};
};

/** Size and age for display only; a check skips the walk because it needs neither. */
const describeEntry = (path, measureSize) => {
	if (measureSize) return measureEntry(path, { measureSize });
	const stat = lstatSync(path);
	return { bytes: null, newestMs: stat.mtimeMs, capped: false, recent: false };
};

const isPlainDirectory = (path) => {
	try {
		const stat = lstatSync(path);
		return stat.isDirectory() && !stat.isSymbolicLink();
	} catch {
		return false;
	}
};

const ageDays = (now, timeMs) =>
	timeMs ? Math.max(0, Math.floor((now - timeMs) / DAY_MS)) : null;

/** Run a bounded external command without a shell. */
export const runBoundedCommand = (command, args, { timeout = 10_000 } = {}) => {
	const result = spawnSync(command, args, {
		encoding: "utf8",
		timeout,
		maxBuffer: 8 * 1024 * 1024,
		stdio: ["ignore", "pipe", "pipe"],
	});
	return {
		ok: !result.error && result.status === 0,
		stdout: result.stdout ?? "",
		stderr: result.error ? result.error.message : (result.stderr ?? ""),
	};
};

const lines = (text) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);

const parseSize = (value) => {
	const match = /^([\d.]+)\s*([kMGT]?B)$/u.exec(value);
	if (!match) return null;
	const scale = { B: 1, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 }[match[2]];
	return Math.round(Number(match[1]) * scale);
};

const readDockerVolumeSizes = (runCommand) => {
	const result = runCommand("docker", ["system", "df", "-v"], {
		timeout: 60_000,
	});
	const sizes = new Map();
	if (!result.ok) return sizes;
	let inVolumes = false;
	for (const line of result.stdout.split("\n")) {
		if (/^VOLUME NAME\s/u.test(line)) {
			inVolumes = true;
			continue;
		}
		if (inVolumes && !line.trim()) break;
		if (!inVolumes) continue;
		const [name, , size] = line.trim().split(/\s+/u);
		const bytes = size ? parseSize(size) : null;
		if (name && bytes !== null) sizes.set(name, bytes);
	}
	return sizes;
};

const findStaleVolumes = ({
	runCommand,
	currentIds,
	now,
	measureSize,
	notes,
}) => {
	const listed = runCommand("docker", [
		"volume",
		"ls",
		"--format",
		`{{.Name}}\t{{.Label "${SUPABASE_PROJECT_LABEL}"}}`,
	]);
	if (!listed.ok) {
		notes.push(
			"Docker is unavailable, so local Supabase volumes were not checked.",
		);
		return { items: [], inUseProjectIds: new Set(), available: false };
	}
	const mounts = runCommand("docker", [
		"ps",
		"--all",
		"--no-trunc",
		"--format",
		"{{.Mounts}}",
	]);
	if (!mounts.ok) {
		notes.push(
			"Docker containers could not be listed, so local Supabase volumes were not checked.",
		);
		return { items: [], inUseProjectIds: new Set(), available: false };
	}
	const inUse = new Set(
		lines(mounts.stdout).flatMap((line) => line.split(",")),
	);
	const volumes = lines(listed.stdout).map((line) => {
		const [name, label = ""] = line.split("\t");
		const projectId =
			label.trim() || SUPABASE_VOLUME_NAME.exec(name)?.[2] || null;
		return { name, projectId };
	});
	const inUseProjectIds = new Set(
		volumes
			.filter((volume) => volume.projectId && inUse.has(volume.name))
			.map((volume) => volume.projectId),
	);
	const stale = volumes.filter(
		(volume) =>
			volume.projectId &&
			isBlendCalcProjectId(volume.projectId) &&
			!currentIds.has(volume.projectId) &&
			!inUseProjectIds.has(volume.projectId) &&
			!inUse.has(volume.name),
	);
	if (!stale.length) return { items: [], inUseProjectIds, available: true };
	const created = new Map();
	const inspected = runCommand("docker", [
		"volume",
		"inspect",
		"--format",
		"{{.Name}}\t{{.CreatedAt}}",
		...stale.map((volume) => volume.name),
	]);
	if (inspected.ok) {
		for (const line of lines(inspected.stdout)) {
			const [name, createdAt] = line.split("\t");
			const time = Date.parse(createdAt);
			if (Number.isFinite(time)) created.set(name, time);
		}
	}
	const sizes = measureSize ? readDockerVolumeSizes(runCommand) : new Map();
	return {
		available: true,
		inUseProjectIds,
		items: stale.map((volume) => ({
			category: "Docker volume",
			kind: "volume",
			target: volume.name,
			projectId: volume.projectId,
			bytes: sizes.get(volume.name) ?? null,
			sizeCapped: false,
			ageDays: ageDays(now, created.get(volume.name)),
			reason: `local Supabase project ${volume.projectId} is not in any current configuration`,
		})),
	};
};

const pathItem = ({
	category,
	target,
	parent,
	measured,
	now,
	reason,
	projectId,
}) => ({
	category,
	kind: "path",
	target,
	parent,
	projectId: projectId ?? null,
	bytes: measured.bytes,
	sizeCapped: measured.capped,
	ageDays: ageDays(now, measured.newestMs),
	reason,
});

const findOldEntries = ({
	category,
	parent,
	names,
	maxAgeMs,
	now,
	measureSize,
	notes,
	reason,
}) => {
	const items = [];
	for (const name of names) {
		const target = join(parent, name);
		let stat;
		try {
			stat = lstatSync(target);
		} catch {
			continue;
		}
		if (stat.isSymbolicLink()) {
			notes.push(`Skipped symlink ${target}; inspect it manually.`);
			continue;
		}
		const measured = measureEntry(target, {
			measureSize,
			cutoffMs: now - maxAgeMs,
		});
		if (measured.recent) continue;
		if (measured.capped) {
			notes.push(
				`Skipped ${target}: too many files to measure its age; inspect it manually.`,
			);
			continue;
		}
		items.push(pathItem({ category, target, parent, measured, now, reason }));
	}
	return items;
};

const childNames = (path) => {
	if (!isPlainDirectory(path)) return [];
	try {
		return readdirSync(path);
	} catch {
		return [];
	}
};

const findStaleWorkdirs = ({
	canonicalRoot,
	currentIds,
	inUseProjectIds,
	now,
	measureSize,
	notes,
}) => {
	const parent = join(canonicalRoot, ".cache", "local-supabase");
	const items = [];
	for (const name of childNames(parent)) {
		if (currentIds.has(name) || inUseProjectIds.has(name)) continue;
		const target = join(parent, name);
		if (!isPlainDirectory(target)) {
			if (lstatSync(target).isSymbolicLink())
				notes.push(`Skipped symlink ${target}; inspect it manually.`);
			continue;
		}
		const measured = describeEntry(target, measureSize);
		items.push(
			pathItem({
				category: "Supabase workdir",
				target,
				parent,
				measured,
				now,
				projectId: name,
				reason: `local Supabase project ${name} is not in any current configuration`,
			}),
		);
	}
	return items;
};

const findFinishedBackups = ({
	developmentRoot,
	statuses,
	now,
	measureSize,
	notes,
}) => {
	const parts = [".local-data", "blendCalc", "backups"];
	let parent = developmentRoot;
	for (const part of parts) {
		parent = join(parent, part);
		if (!existsSync(parent)) return [];
		if (!isPlainDirectory(parent)) {
			notes.push(
				`Skipped task backups: ${parent} is not a plain directory; inspect it manually.`,
			);
			return [];
		}
	}
	if (!statuses)
		notes.push(
			"The Project mirror is unavailable, so task backups were judged by age only.",
		);
	const items = [];
	for (const name of childNames(parent)) {
		if (PROTECTED_BACKUP_NAME.test(name)) continue;
		const target = join(parent, name);
		if (lstatSync(target).isSymbolicLink()) {
			notes.push(`Skipped symlink ${target}; inspect it manually.`);
			continue;
		}
		const tickets = statuses ? ticketIdsInName(name, statuses) : [];
		if (tickets.length) {
			if (!tickets.every((taskId) => statuses.get(taskId) === "Done")) continue;
			const measured = describeEntry(target, measureSize);
			items.push(
				pathItem({
					category: "Task backup",
					target,
					parent,
					measured,
					now,
					reason: `${tickets.join(", ")} ${tickets.length === 1 ? "is" : "are"} Done`,
				}),
			);
			continue;
		}
		items.push(
			...findOldEntries({
				category: "Task backup",
				parent,
				names: [name],
				maxAgeMs: UNTAGGED_BACKUP_MAX_AGE_MS,
				now,
				measureSize,
				notes,
				reason: "names no ticket and is older than 7 days",
			}),
		);
	}
	return items;
};

/**
 * Find BlendCalc's local leftovers.
 * `checkoutRoot` owns per-checkout output; `canonicalRoot` owns shared local state.
 */
export const findLocalLeftovers = ({
	checkoutRoot,
	canonicalRoot,
	worktreeRoots = [canonicalRoot],
	runCommand = runBoundedCommand,
	now = Date.now(),
	measureSize = true,
}) => {
	const notes = [];
	const currentIds = readCurrentProjectIds(
		[...new Set([canonicalRoot, checkoutRoot, ...worktreeRoots])].filter(
			Boolean,
		),
	);
	const volumes = findStaleVolumes({
		runCommand,
		currentIds,
		now,
		measureSize,
		notes,
	});
	const testResults = join(checkoutRoot, "test-results");
	const vercel = join(checkoutRoot, ".vercel");
	const temporary = join(checkoutRoot, ".cache", "tmp");
	const items = [
		...volumes.items,
		...findStaleWorkdirs({
			canonicalRoot,
			currentIds,
			inUseProjectIds: volumes.inUseProjectIds,
			now,
			measureSize,
			notes,
		}),
		...findOldEntries({
			category: "Test output",
			parent: testResults,
			names: childNames(testResults).filter(
				(name) => !RETAINED_TEST_RESULT_FILES.includes(name),
			),
			maxAgeMs: OUTPUT_MAX_AGE_MS,
			now,
			measureSize,
			notes,
			reason: "test output older than 1 day",
		}),
		...findOldEntries({
			category: "Test output",
			parent: checkoutRoot,
			names: existsSync(join(checkoutRoot, "playwright-report"))
				? ["playwright-report"]
				: [],
			maxAgeMs: OUTPUT_MAX_AGE_MS,
			now,
			measureSize,
			notes,
			reason: "browser report older than 1 day",
		}),
		...findOldEntries({
			category: "Build output",
			parent: vercel,
			names: childNames(vercel).filter((name) =>
				VERCEL_BUILD_OUTPUT.includes(name),
			),
			maxAgeMs: OUTPUT_MAX_AGE_MS,
			now,
			measureSize,
			notes,
			reason: "Vercel build output older than 1 day",
		}),
		...findOldEntries({
			category: "Temporary file",
			parent: temporary,
			names: childNames(temporary),
			maxAgeMs: TEMPORARY_MAX_AGE_MS,
			now,
			measureSize,
			notes,
			reason: "temporary file older than 7 days",
		}),
		...findFinishedBackups({
			developmentRoot: dirname(canonicalRoot),
			statuses: readTicketStatuses(
				join(
					canonicalRoot,
					"docs",
					"workspace",
					"project",
					"project-items.json",
				),
			),
			now,
			measureSize,
			notes,
		}),
	];
	return { items, notes, dockerAvailable: volumes.available };
};

const makeDirectoriesWritable = (path) => {
	const stack = [path];
	while (stack.length) {
		const current = stack.pop();
		const stat = lstatSync(current);
		if (!stat.isDirectory()) continue;
		chmodSync(current, stat.mode | 0o700);
		for (const name of readdirSync(current)) stack.push(join(current, name));
	}
};

const removePath = (item) => {
	let stat;
	try {
		stat = lstatSync(item.target);
	} catch {
		return { item, removed: true, detail: "already gone" };
	}
	if (stat.isSymbolicLink())
		return { item, removed: false, detail: "refused a symlink" };
	if (
		dirname(item.target) !== item.parent ||
		!basename(item.target) ||
		realpathSync(dirname(item.target)) !== realpathSync(item.parent)
	)
		return { item, removed: false, detail: "refused an unexpected location" };
	try {
		rmSync(item.target, { recursive: true });
	} catch (error) {
		// Node reports ENOTEMPTY when a nested folder is read-only.
		if (!["EACCES", "EPERM", "ENOTEMPTY"].includes(error.code))
			return { item, removed: false, detail: error.message };
		// Rehearsal snapshot copies are read-only; restore owner write access first.
		makeDirectoriesWritable(item.target);
		rmSync(item.target, { recursive: true });
	}
	return { item, removed: true, detail: "" };
};

/** Remove the given leftovers: volumes by exact name, then validated paths. */
export const removeLocalLeftovers = (
	items,
	{ runCommand = runBoundedCommand } = {},
) => {
	const results = [];
	const keptProjects = new Set();
	for (const item of items.filter((entry) => entry.kind === "volume")) {
		const result = runCommand("docker", ["volume", "rm", item.target], {
			timeout: 60_000,
		});
		results.push({
			item,
			removed: result.ok,
			detail: result.ok ? "" : lines(result.stderr)[0] || "Docker refused",
		});
		if (!result.ok) keptProjects.add(item.projectId);
	}
	for (const item of items.filter((entry) => entry.kind === "path")) {
		if (item.projectId && keptProjects.has(item.projectId)) {
			results.push({
				item,
				removed: false,
				detail: "kept because a volume of this project was not removed",
			});
			continue;
		}
		results.push(removePath(item));
	}
	return results;
};

export const formatBytes = (bytes, capped = false) => {
	if (bytes === null || bytes === undefined) return "size unknown";
	const units = ["B", "KiB", "MiB", "GiB", "TiB"];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const text = `${unit ? value.toFixed(1) : value} ${units[unit]}`;
	return capped ? `at least ${text}` : text;
};

const describeItem = (item) => {
	const age = item.ageDays === null ? "age unknown" : `${item.ageDays} d old`;
	return `  ${item.category.padEnd(16)} ${item.target}\n${" ".repeat(19)}${formatBytes(item.bytes, item.sizeCapped)}, ${age}: ${item.reason}`;
};

export const NOT_COVERED =
	"Not covered here: Git worktrees and branches, Docker images and anonymous volumes (global handoff check); Rehearsal runtimes and snapshots (`npx rehearsal cleanup`).";

/** Format a preview or check report. */
export const formatLeftoverReport = ({ items, notes }, { mode }) => {
	const output = [
		mode === "check"
			? "BlendCalc local leftovers — check"
			: "BlendCalc local leftovers — preview (nothing was removed)",
	];
	if (!items.length) output.push("  No leftovers found.");
	for (const item of items) output.push(describeItem(item));
	for (const note of notes) output.push(`Note: ${note}`);
	if (items.length) {
		const known = items.filter((item) => item.bytes !== null);
		const total = known.reduce((sum, item) => sum + item.bytes, 0);
		output.push(
			`${items.length} leftover${items.length === 1 ? "" : "s"}${known.length ? `, ${formatBytes(total)} measured` : ""}.`,
		);
		output.push(
			mode === "check"
				? "Review them with `npm run cleanup`, then remove them with `npm run cleanup -- --write`."
				: "Remove them with `npm run cleanup -- --write`.",
		);
	}
	output.push(NOT_COVERED);
	return output.join("\n");
};

/**
 * Exit status contract relied on by the global handoff check:
 * `check` fails while any leftover exists; `write` fails if anything was kept.
 */
export const leftoverExitCode = (mode, { items }, results = []) => {
	if (mode === "check") return items.length ? 1 : 0;
	if (mode === "write")
		return results.every((result) => result.removed) ? 0 : 1;
	return 0;
};

/** Format the result of `--write`. */
export const formatRemovalReport = (results, notes) => {
	const output = ["BlendCalc local leftovers — removal"];
	if (!results.length) output.push("  No leftovers found.");
	for (const { item, removed, detail } of results)
		output.push(
			`  ${removed ? "Removed" : "Kept   "} ${item.category.padEnd(16)} ${item.target}${detail ? ` (${detail})` : ""}`,
		);
	for (const note of notes) output.push(`Note: ${note}`);
	const removed = results.filter((result) => result.removed);
	const freed = removed
		.map((result) => result.item.bytes)
		.filter((bytes) => bytes !== null);
	output.push(
		`${removed.length} of ${results.length} removed${freed.length ? `, about ${formatBytes(freed.reduce((sum, bytes) => sum + bytes, 0))} freed` : ""}.`,
	);
	output.push(NOT_COVERED);
	return output.join("\n");
};
