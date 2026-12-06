/**
 * Purpose: Find and remove BlendCalc's local leftovers so only current work and the
 * state maintained workflows still read stay on disk.
 * Preview: `npm run cleanup`
 * Run: `npm run cleanup -- --write`
 * Validate only: `npm run cleanup:check` (exits 1 while any leftover exists)
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { getCanonicalLocalRepositoryRoot } from "../../lib/environment/local_supabase_workdir.mjs";
import {
	findLocalLeftovers,
	formatLeftoverReport,
	formatRemovalReport,
	leftoverExitCode,
	removeLocalLeftovers,
} from "../../lib/environment/local_leftovers.mjs";
import { createCleanProcessEnvironment } from "../../lib/environment/runtime_environment.mjs";

const usage = "Usage: npm run cleanup [-- --write]  |  npm run cleanup:check";
const args = process.argv.slice(2);
if (
	args.some((arg) => !["--write", "--check"].includes(arg)) ||
	(args.includes("--write") && args.includes("--check"))
) {
	console.error(usage);
	process.exit(2);
}
const mode = args.includes("--check")
	? "check"
	: args.includes("--write")
		? "write"
		: "preview";

const git = (args) =>
	execFileSync("git", args, {
		encoding: "utf8",
		env: createCleanProcessEnvironment(),
		stdio: ["ignore", "pipe", "ignore"],
	}).trim();

const checkoutRoot = git(["rev-parse", "--show-toplevel"]);
const canonicalRoot = getCanonicalLocalRepositoryRoot(checkoutRoot);
const worktreeRoots = git([
	"-C",
	canonicalRoot,
	"worktree",
	"list",
	"--porcelain",
])
	.split("\n")
	.filter((line) => line.startsWith("worktree "))
	.map((line) => line.slice("worktree ".length))
	.filter((path) => existsSync(path));

const report = findLocalLeftovers({
	checkoutRoot,
	canonicalRoot,
	worktreeRoots,
	measureSize: mode !== "check",
});

if (mode === "write") {
	const results = removeLocalLeftovers(report.items);
	console.log(formatRemovalReport(results, report.notes));
	process.exit(leftoverExitCode(mode, report, results));
}

console.log(formatLeftoverReport(report, { mode }));
process.exit(leftoverExitCode(mode, report));
