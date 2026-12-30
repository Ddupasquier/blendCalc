/**
 * Purpose: Fast-forward `main` to a verified `staging` commit once every check that
 * protects `main` passed on that exact commit. The Promote Main workflow runs this
 * after each staging check; run it from a checkout when GitHub refuses the automatic
 * token, for example for a commit that changes workflow files.
 * Run: `npm run release:promote`
 * Preview: `npm run release:promote -- --dry-run`
 * Options: `--candidate <commit>` promotes that staging commit instead of the head;
 * `--dispatch-documentation` starts the documentation publish after the push.
 */

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { runMainPromotion } from "../../lib/releases/mainPromotion.mjs";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const args = process.argv.slice(2);
const knownFlags = new Set([
	"--candidate",
	"--dispatch-documentation",
	"--dry-run",
]);
const unknown = args.filter((argument, index) =>
	argument.startsWith("--")
		? !knownFlags.has(argument)
		: args[index - 1] !== "--candidate",
);
if (unknown.length > 0) {
	throw new Error(`Unknown option: ${unknown.join(" ")}`);
}
const candidateIndex = args.indexOf("--candidate");
const candidate = candidateIndex >= 0 ? args[candidateIndex + 1] : undefined;
if (candidateIndex >= 0 && !candidate) {
	throw new Error("--candidate requires a commit ID.");
}

const run = (command) => (commandArguments) =>
	execFileSync(command, commandArguments, {
		cwd: repositoryRoot,
		encoding: "utf8",
		maxBuffer: 8 * 1024 * 1024,
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
const runGh = run("gh");

const result = runMainPromotion({
	candidate,
	dispatchDocumentation: args.includes("--dispatch-documentation"),
	dryRun: args.includes("--dry-run"),
	repository:
		process.env.GITHUB_REPOSITORY ||
		runGh([
			"repo",
			"view",
			"--json",
			"nameWithOwner",
			"--jq",
			".nameWithOwner",
		]),
	runGh,
	runGit: run("git"),
});
process.exitCode = result.exitCode;
