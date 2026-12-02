import { readFile, readdir } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

const listSourceFiles = async () => {
	// Each timed test gets a fresh inventory, including untracked source. Overlapping
	// roots share directory reads without caching source across tests or deadlines.
	const inventories = new Map<string, Promise<string[]>>();
	const listTypeScriptFiles = (directory: string): Promise<string[]> => {
		const existing = inventories.get(directory);
		if (existing) return existing;
		const pending = (async () => {
			const paths: string[] = [];
			for (const entry of await readdir(directory, { withFileTypes: true })) {
				const path = join(directory, entry.name);
				if (entry.isDirectory())
					paths.push(...(await listTypeScriptFiles(path)));
				else if (extname(entry.name) === ".ts") paths.push(path);
			}
			return paths;
		})();
		inventories.set(directory, pending);
		return pending;
	};
	// Each root awaits one directory at a time: at most three directory reads
	// and eight subsequent source reads are active, with no recursive fan-out.
	const [server, routes, runtime] = await Promise.all([
		listTypeScriptFiles(join(root, "src/lib/server")),
		listTypeScriptFiles(join(root, "src/routes")),
		listTypeScriptFiles(join(root, "src")),
	]);
	return {
		server: [
			...server,
			...routes.filter((path) =>
				/(?:\+server|\+page\.server|\+layout\.server)\.ts$/.test(path),
			),
			join(root, "src/hooks.server.ts"),
		],
		runtime: runtime.filter((path) => !path.endsWith("database.types.ts")),
	};
};

const findMatches = async (domain: "server" | "runtime", pattern: RegExp) => {
	const paths = (await listSourceFiles())[domain];
	const matches = new Array<string | undefined>(paths.length);
	let nextIndex = 0;
	await Promise.all(
		Array.from({ length: Math.min(8, paths.length) }, async () => {
			while (nextIndex < paths.length) {
				const index = nextIndex++;
				const path = paths[index];
				const source = await readFile(path, "utf8");
				if (pattern.test(source)) matches[index] = relative(root, path);
			}
		}),
	);
	return matches.filter((path) => path !== undefined);
};

describe("server request boundary", () => {
	it("keeps outbound fetch calls behind the shared request policy", async () => {
		expect(await findMatches("server", /\bfetch\s*\(/)).toEqual([]);
	});

	it("keeps server database reads limited to named columns", async () => {
		expect(
			await findMatches("runtime", /\.select\(\s*["']\*["']\s*\)/),
		).toEqual([]);
	});

	it("keeps request-body parsing behind byte-limited readers", async () => {
		expect(
			await findMatches(
				"server",
				/\brequest\.(?:arrayBuffer|blob|formData|json|text)\s*\(/,
			),
		).toEqual([]);
	});
});
