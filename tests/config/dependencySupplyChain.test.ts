import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import {
	mkdtemp,
	mkdir,
	readFile,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import type { WebSocket as WebSocketConnection } from "ws";

type PackageMetadata = {
	allowScripts?: Record<string, boolean>;
	devDependencies?: Record<string, string>;
};

type PackageLock = {
	packages: Record<
		string,
		{ integrity?: string; resolved?: string; version?: string }
	>;
};

const packageMetadata = JSON.parse(
	readFileSync("package.json", "utf8"),
) as PackageMetadata;
const packageLock = JSON.parse(
	readFileSync("package-lock.json", "utf8"),
) as PackageLock;

describe("dependency supply-chain configuration", () => {
	it("resolves the plugin's reviewed security fork without changing the plugin", () => {
		const plugin =
			packageLock.packages["node_modules/@sveltejs/vite-plugin-svelte"];
		const patched =
			packageLock.packages[
				"node_modules/@sveltejs/vite-plugin-svelte/node_modules/deepmerge"
			];
		expect(plugin.version).toBe("7.2.0");
		expect(patched.version).toBe("4.3.2");
		expect(patched.resolved).toBe(
			"https://registry.npmjs.org/@oss-cve-patches/deepmerge/-/deepmerge-4.3.2.tgz",
		);
		expect(patched.integrity).toBe(
			"sha512-+bwDJSwj3aBdqYf5FetlCvGMrh4LAemnTwmTdN8QaNj4R4+EYuQostFyu2fr2wTACTqCOkYSg7Kju8xrUwxyRg==",
		);
		expect(packageLock.packages).not.toHaveProperty("node_modules/deepmerge");
	});

	describe("the merge implementation actually resolved by the Svelte plugin", () => {
		const localRequire = createRequire(import.meta.url);
		const pluginRequire = createRequire(
			localRequire.resolve("@sveltejs/vite-plugin-svelte"),
		);
		const merge = pluginRequire("deepmerge") as (
			target: Record<string, unknown>,
			source: Record<string, unknown>,
			options?: {
				arrayMerge: (target: unknown[], source: unknown[]) => unknown[];
			},
		) => Record<string, unknown>;

		it.each(["target", "source", "null-prototype", "nested"])(
			"rejects prototype replacement from %s while preserving ordinary options",
			(position) => {
				const hostile = JSON.parse(
					'{"__proto__":{"pollutionCanary":true},"safe":7}',
				);
				const result =
					position === "target"
						? merge(hostile, { enabled: true })
						: position === "source"
							? merge({}, hostile)
							: position === "null-prototype"
								? merge(Object.create(null), hostile)
								: merge(
										{ compilerOptions: null },
										{ compilerOptions: hostile },
									);
				const checked = position === "nested" ? result.compilerOptions : result;
				expect(Object.getPrototypeOf(checked)).toBe(Object.prototype);
				expect(Object.hasOwn(checked as object, "__proto__")).toBe(false);
				expect(checked).toHaveProperty("safe", 7);
				expect(checked).not.toHaveProperty("pollutionCanary");
				expect(Object.prototype).not.toHaveProperty("pollutionCanary");
			},
		);

		it("preserves the plugin's replacement-array and nested-option semantics", () => {
			const preprocess = () => "preprocess";
			const target = {
				compilerOptions: { dev: true },
				preprocess: [() => "old"],
			};
			const source = {
				compilerOptions: { css: "external" },
				preprocess: [preprocess],
			};
			const result = merge(target, source, {
				arrayMerge: (_target, incoming) => incoming,
			});
			expect(result).toEqual({
				compilerOptions: { dev: true, css: "external" },
				preprocess: [preprocess],
			});
			expect(target.compilerOptions).toEqual({ dev: true });
			expect(source.compilerOptions).toEqual({ css: "external" });
		});
	});

	it("allows only exact installed package script versions", () => {
		const entries = Object.entries(packageMetadata.allowScripts ?? {});
		expect(entries.length).toBeGreaterThan(0);

		for (const [specifier, enabled] of entries) {
			const versionSeparator = specifier.lastIndexOf("@");
			const packageName = specifier.slice(0, versionSeparator);
			const version = specifier.slice(versionSeparator + 1);

			expect(enabled, specifier).toBe(true);
			expect(packageName, specifier).not.toBe("");
			expect(version, specifier).toMatch(/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/);
			const installedVersions = Object.entries(packageLock.packages)
				.filter(([packagePath]) =>
					packagePath.endsWith(`node_modules/${packageName}`),
				)
				.map(([, metadata]) => metadata.version);
			expect(installedVersions, specifier).toContain(version);
		}
	});

	it("does not grant wildcard script approval", () => {
		const allowedSpecifiers = Object.keys(packageMetadata.allowScripts ?? {});
		expect(allowedSpecifiers).not.toContain("*");
		expect(
			allowedSpecifiers.every((specifier) => !specifier.includes("*")),
		).toBe(true);
	});

	it("installs the exact public Rehearsal release from npm", () => {
		const packageName = "@rehearsal-db/core";
		const version = "2.21.0";
		const installedPackage =
			packageLock.packages[`node_modules/${packageName}`];

		expect(packageMetadata.devDependencies?.[packageName]).toBe(version);
		expect(installedPackage?.version).toBe(version);
		expect(installedPackage?.resolved).toBe(
			`https://registry.npmjs.org/@rehearsal-db/core/-/core-${version}.tgz`,
		);
		expect(installedPackage?.integrity).toBe(
			"sha512-hTABAlzBrzZY23WfRT0mh4C2IqMcMoXl/3QuRx9Hu3kN71U37QDjy47PsoX0Ns9NHDgDVP1LHHSBORTKHFrgkw==",
		);
	});

	it("keeps patched image and parser packages above their security floors", () => {
		for (const [name, minimum] of [
			["sharp", [0, 35, 5]],
			["source-map-js", [1, 2, 2]],
			["postcss-selector-parser", [7, 1, 8]],
			["vitest", [4, 1, 12]],
			["@vitest/mocker", [4, 1, 12]],
		] as const) {
			const version = packageLock.packages[`node_modules/${name}`]?.version;
			expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
			const actual = version!.split(".").map(Number);
			const order = actual.findIndex((part, index) => part !== minimum[index]);
			expect(order === -1 || actual[order] > minimum[order], name).toBe(true);
		}
	});

	it("keeps every resolved affected package above the current security floor", () => {
		for (const [name, minimum] of [
			["cross-spawn", [7, 1, 0]],
			["domutils", [4, 1, 0]],
			["glob", [15, 0, 5]],
			["js-yaml", [4, 3, 3]],
			["minimatch", [11, 0, 25]],
			["parse5", [8, 1, 1]],
			["plist", [5, 0, 1]],
			["tar", [8, 2, 2]],
			["ws", [8, 23, 2]],
		] as const) {
			const packages = Object.entries(packageLock.packages).filter(([path]) =>
				path.endsWith(`node_modules/${name}`),
			);
			expect(packages.length, name).toBeGreaterThan(0);
			for (const [path, metadata] of packages) {
				expect(metadata.version, path).toMatch(/^\d+\.\d+\.\d+$/);
				const actual = metadata.version!.split(".").map(Number);
				const order = actual.findIndex(
					(part, index) => part !== minimum[index],
				);
				expect(order === -1 || actual[order] > minimum[order], path).toBe(true);
			}
		}
	});
});

const securityFixtures: string[] = [];
afterEach(async () => {
	for (const root of securityFixtures.splice(0))
		await rm(root, { recursive: true, force: true });
});
const securityFixture = async () => {
	const root = await mkdtemp(join(tmpdir(), "dependency-compatibility-"));
	securityFixtures.push(root);
	return root;
};
const projectRequire = createRequire(import.meta.url);
const fromConsumer = (name: string) =>
	createRequire(projectRequire.resolve(name));

describe("scoped glob and minimatch security compatibility", () => {
	// Package initialization is setup, not the behavior under the five-second test budget.
	const { nodeFileTrace } = projectRequire("@vercel/nft");
	const { ESLint } = projectRequire("eslint");
	it("repairs only the affected consumers while preserving their reviewed versions", () => {
		for (const [name, version] of [
			["@vercel/nft", "1.10.2"],
			["rimraf", "6.1.3"],
			["eslint", "10.9.0"],
			["@eslint/config-array", "0.23.5"],
			["@typescript-eslint/typescript-estree", "8.67.0"],
		] as const) {
			expect(packageLock.packages[`node_modules/${name}`].version).toBe(
				version,
			);
			const consumer = fromConsumer(name);
			if (name === "rimraf" || name === "@vercel/nft") {
				expect(consumer("glob/package.json").version).toBe("15.0.5");
				const globRequire = createRequire(consumer.resolve("glob"));
				expect(globRequire("minimatch/package.json").version).toBe("11.0.31");
			} else expect(consumer("minimatch/package.json").version).toBe("11.0.31");
		}
	});

	it("keeps NFT wildcard assets and dotfiles while excluding nested node_modules", async ({
		onTestFailed,
	}) => {
		let phase = "fixture";
		onTestFailed(() =>
			console.error(JSON.stringify({ consumer: "nft", phase })),
		);
		const root = await securityFixture();
		await mkdir(join(root, "assets/node_modules/private"), { recursive: true });
		await writeFile(
			join(root, "entry.cjs"),
			"require('node:fs').readFileSync(__dirname + '/assets/' + process.env.SYNTHETIC_ASSET);\n",
		);
		await writeFile(join(root, "assets/visible.txt"), "asset");
		await writeFile(join(root, "assets/.hidden.txt"), "dot asset");
		await writeFile(
			join(root, "assets/node_modules/private/not-an-asset.txt"),
			"excluded",
		);
		phase = "trace";
		const result = await nodeFileTrace([join(root, "entry.cjs")], {
			base: root,
			processCwd: root,
		});
		phase = "assertions";
		expect([...result.fileList]).toEqual(
			expect.arrayContaining([
				"entry.cjs",
				"assets/visible.txt",
				"assets/.hidden.txt",
			]),
		);
		expect(
			[...result.fileList].some((name: string) =>
				name.includes("assets/node_modules/"),
			),
		).toBe(false);
		expect([...result.warnings]).toEqual([]);
	});

	it("keeps rimraf async/sync brace matching inside an owned tree and preserves the outside sentinel", async () => {
		const root = await securityFixture();
		const directory = join(root, "remove");
		await mkdir(directory);
		await writeFile(join(root, "sentinel.txt"), "keep");
		await writeFile(join(directory, "one.txt"), "remove");
		await writeFile(join(directory, "two.log"), "remove");
		await writeFile(join(directory, ".hidden.txt"), "remove");
		await writeFile(join(directory, "keep.json"), "keep");
		const { rimraf, rimrafSync } = projectRequire("rimraf");
		await rimraf(join(directory, "*.{txt,log}"), { glob: { dot: true } });
		expect(await readFile(join(directory, "keep.json"), "utf8")).toBe("keep");
		await writeFile(join(directory, "three.txt"), "remove");
		rimrafSync(join(directory, "*.txt"), { glob: { dot: true } });
		expect(await readFile(join(root, "sentinel.txt"), "utf8")).toBe("keep");
		expect(
			await import("node:fs/promises").then((fs) => fs.readdir(directory)),
		).toEqual(["keep.json"]);
	});

	it("preserves actual ESLint file discovery, ignore boundaries and partial glob traversal", async ({
		onTestFailed,
	}) => {
		let phase = "fixture";
		onTestFailed(() =>
			console.error(JSON.stringify({ consumer: "eslint", phase })),
		);
		const root = await securityFixture();
		await mkdir(join(root, "nested/deeper"), { recursive: true });
		await mkdir(join(root, "ignored"));
		await writeFile(
			join(root, "nested/deeper/valid.js"),
			"console.log('valid');\n",
		);
		await writeFile(
			join(root, "nested/deeper/unused.js"),
			"const unused = 1;\n",
		);
		await writeFile(
			join(root, "ignored/not-linted.js"),
			"const ignored = 1;\n",
		);
		phase = "configuration";
		const lint = new ESLint({
			cwd: root,
			overrideConfigFile: true,
			overrideConfig: [
				{ ignores: ["ignored/**"] },
				{ files: ["**/*.js"], rules: { "no-unused-vars": "error" } },
			],
		});
		phase = "lint-files";
		const results = await lint.lintFiles(["**/*.js"]);
		phase = "assertions";
		expect(
			results
				.map((row: { filePath: string }) => row.filePath.slice(root.length + 1))
				.sort(),
		).toEqual(["nested/deeper/unused.js", "nested/deeper/valid.js"]);
		expect(
			results.flatMap((row: { messages: { ruleId: string }[] }) =>
				row.messages.map((item) => item.ruleId),
			),
		).toEqual(["no-unused-vars"]);
		const { minimatch } = fromConsumer("@typescript-eslint/typescript-estree")(
			"minimatch",
		);
		expect(minimatch(".config/check.js", ".config/*.js", { dot: true })).toBe(
			true,
		);
		expect(minimatch("src/check.ts", ".config/*.js", { dot: true })).toBe(
			false,
		);
	});

	it("bounds globparts amplification in each actual minimatch consumer in a separate child", () => {
		for (const name of [
			"eslint",
			"@eslint/config-array",
			"@typescript-eslint/typescript-estree",
		]) {
			const resolved = fromConsumer(name).resolve("minimatch");
			const script = `const assert=require('node:assert/strict');const {Minimatch}=require(${JSON.stringify(resolved)});const m=new Minimatch('**/../'.repeat(12)+'*.txt',{optimizationLevel:2,braceExpandMax:32});assert.ok(m.set.length<=32);`;
			const child = spawnSync(process.execPath, ["-e", script], {
				timeout: 3000,
				encoding: "utf8",
				maxBuffer: 65536,
			});
			expect(child.error, name).toBeUndefined();
			expect(child.status, name).toBe(0);
		}
	});

	it("preserves literal escape matching in every minimatch consumer", () => {
		for (const name of [
			"eslint",
			"@eslint/config-array",
			"@typescript-eslint/typescript-estree",
			"@vercel/nft",
			"rimraf",
		]) {
			const { escape, minimatch } = fromConsumer(name)("minimatch");
			for (const literal of ["!secret.txt", "#notes.md", "[draft]*?.txt"]) {
				for (const windowsPathsNoEscape of [false, true]) {
					const options = { windowsPathsNoEscape };
					const pattern = escape(literal, options);
					expect(
						minimatch(literal, pattern, options),
						`${name}: ${literal}`,
					).toBe(true);
					expect(minimatch("unrelated.txt", pattern, options), name).toBe(
						false,
					);
				}
			}
		}
	});

	it("applies the explicit brace expansion bound to glob ignore patterns", async () => {
		const root = await securityFixture();
		await writeFile(join(root, "aaaaaaaa"), "inside the first 32 expansions");
		await writeFile(join(root, "bbbbbbbb"), "outside the first 32 expansions");
		for (const name of ["@vercel/nft", "rimraf"]) {
			const resolved = fromConsumer(name).resolve("glob");
			const script = `const assert=require('node:assert/strict');const {Glob}=require(${JSON.stringify(resolved)});assert.deepEqual(new Glob('*',{cwd:${JSON.stringify(root)},ignore:'{a,b}'.repeat(8),braceExpandMax:32}).walkSync(),['bbbbbbbb']);`;
			const child = spawnSync(process.execPath, ["-e", script], {
				timeout: 3000,
				encoding: "utf8",
				maxBuffer: 65536,
			});
			expect(child.error, name).toBeUndefined();
			expect(child.status, `${name}: ${child.stderr}`).toBe(0);
		}
	});

	it("stops actual glob filesystem traversal after AbortSignal cancellation", async () => {
		const root = await securityFixture();
		await mkdir(join(root, "nested/deeper"), { recursive: true });
		await writeFile(join(root, "nested/deeper/value.txt"), "value");
		const resolved = fromConsumer("@vercel/nft").resolve("glob");
		const script = `const assert=require('node:assert/strict');const fs=require('node:fs');const {glob}=require(${JSON.stringify(resolved)});const controller=new AbortController();let afterAbort=0,reads=0;const observed={...fs,readdir(...args){reads++;if(controller.signal.aborted)afterAbort++;const callback=args.pop();fs.readdir(...args,(...result)=>{controller.abort();callback(...result)})}};(async()=>{assert.ok((await glob('**/*',{cwd:${JSON.stringify(root)}})).length>=3);await assert.rejects(glob('**/*',{cwd:${JSON.stringify(root)},fs:observed,signal:controller.signal}));await new Promise(r=>setTimeout(r,50));assert.ok(reads>0);assert.equal(afterAbort,0)})().catch(()=>process.exitCode=1);`;
		const child = spawnSync(process.execPath, ["-e", script], {
			timeout: 3000,
			encoding: "utf8",
			maxBuffer: 65536,
		});
		expect(child.error).toBeUndefined();
		expect(child.status).toBe(0);
	});
});

describe("archive, process and WebSocket consumer compatibility", () => {
	it.each([
		["android-template.tar.gz", "app/build.gradle", "com.android.application"],
		[
			"ios-spm-template.tar.gz",
			"App/CapApp-SPM/Package.swift",
			'name: "CapApp-SPM"',
		],
		[
			"ios-pods-template.tar.gz",
			"App/Podfile",
			"@capacitor/ios/scripts/pods_helpers",
		],
	])(
		"extracts Capacitor's actual %s through its template consumer",
		async (archive, expectedFile, expectedContent) => {
			const root = await securityFixture();
			const capacitorRoot = dirname(
				projectRequire.resolve("@capacitor/cli/package.json"),
			);
			const { extractTemplate } = projectRequire(
				join(capacitorRoot, "dist/util/template.js"),
			);
			expect(fromConsumer("@capacitor/cli")("tar/package.json").version).toBe(
				"8.2.2",
			);
			const output = join(root, "extracted");
			await extractTemplate(join(capacitorRoot, "assets", archive), output);
			expect(await readFile(join(output, expectedFile), "utf8")).toContain(
				expectedContent,
			);
		},
	);

	it.each(["@capacitor/cli", "native-run"])(
		"reads and writes a property list through %s's plist dependency",
		(consumer) => {
			const consumerRequire = fromConsumer(consumer);
			// plist 5 exports no package.json, so the lockfile names the version loaded.
			expect(consumerRequire.resolve("plist")).toContain(
				join("node_modules", "plist", "dist"),
			);
			expect(packageLock.packages["node_modules/plist"]?.version).toBe("5.2.2");
			// Capacitor loads plist both as a default import and by named exports.
			const loaded = consumerRequire("plist");
			const defaultImport = loaded.default ?? loaded;
			const entries = {
				CFBundleDisplayName: "blendCalc",
				CFBundleVersion: 7,
				UIRequiresFullScreen: true,
				UISupportedInterfaceOrientations: ["UIInterfaceOrientationPortrait"],
				NSAppTransportSecurity: { NSAllowsArbitraryLoads: false },
			};
			const document = loaded.build(entries);
			expect(document).toContain("<key>CFBundleDisplayName</key>");
			expect(loaded.parse(document)).toEqual(entries);
			expect(defaultImport.parse(defaultImport.build(entries))).toEqual(
				entries,
			);
		},
	);

	it.each([
		"@mapbox/node-pre-gyp",
		"node-pre-gyp",
		"node-pre-gyp/lib/pre-binding",
		"node-pre-gyp/lib/pre-binding.js",
	])(
		"traces the native binary found through %s without executing it",
		async (bindingModule) => {
			const root = await securityFixture();
			const nativePackage = join(root, "node_modules/synthetic-native");
			const binary = "node_modules/synthetic-native/lib/binding/native.node";
			await mkdir(join(nativePackage, "lib/binding"), { recursive: true });
			const bindingPackage = bindingModule.startsWith("@mapbox/")
				? "@mapbox/node-pre-gyp"
				: "node-pre-gyp";
			await mkdir(dirname(join(root, "node_modules", bindingPackage)), {
				recursive: true,
			});
			// Use the installed package for each recognized import spelling; never load
			// the dummy native binary or invoke its archive/install commands.
			await symlink(
				dirname(projectRequire.resolve("@mapbox/node-pre-gyp/package.json")),
				join(root, "node_modules", bindingPackage),
				"dir",
			);
			await writeFile(
				join(nativePackage, "package.json"),
				JSON.stringify({
					name: "synthetic-native",
					version: "1.0.0",
					main: "index.js",
					binary: {
						module_name: "native",
						module_path: "lib/binding",
						host: "https://example.invalid/",
					},
				}),
			);
			await writeFile(
				join(nativePackage, "index.js"),
				`module.exports=require(require(${JSON.stringify(bindingModule)}).find(__dirname+'/package.json'));\n`,
			);
			await writeFile(join(root, binary), "synthetic binary: trace only");
			await writeFile(
				join(root, "entry.cjs"),
				"require('synthetic-native');\n",
			);
			const pregyp = fromConsumer("@vercel/nft")("@mapbox/node-pre-gyp");
			expect(pregyp.find(join(nativePackage, "package.json"))).toBe(
				join(root, binary),
			);
			expect(
				fromConsumer("@mapbox/node-pre-gyp")("tar/package.json").version,
			).toBe("8.2.2");
			const { nodeFileTrace } = projectRequire("@vercel/nft");
			const result = await nodeFileTrace([join(root, "entry.cjs")], {
				base: root,
				processCwd: root,
			});
			expect([...result.fileList]).toEqual(
				expect.arrayContaining([
					"entry.cjs",
					"node_modules/synthetic-native/index.js",
					binary,
				]),
			);
			expect([...result.warnings]).toEqual([]);
		},
	);

	it.each(["eslint", "@ionic/utils-subprocess"])(
		"preserves literal process arguments for %s's cross-spawn",
		(name) => {
			const consumer = fromConsumer(name);
			expect(consumer("cross-spawn/package.json").version).toBe("7.1.2");
			const argumentsToEcho = [
				"space value",
				'quote"value',
				"&literal",
				"!value",
			];
			const result = consumer("cross-spawn").sync(
				process.execPath,
				[
					"-e",
					"process.stdout.write(JSON.stringify(process.argv.slice(1)))",
					"--",
					...argumentsToEcho,
				],
				{ encoding: "utf8", timeout: 3000 },
			);
			expect(result.error ?? undefined).toBeUndefined();
			expect(result.status).toBe(0);
			expect(JSON.parse(result.stdout)).toEqual(argumentsToEcho);
		},
	);

	it("keeps local WebSocket messages and automatic pong responses working", async () => {
		const { WebSocket, WebSocketServer } = projectRequire("ws");
		const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
		const signal = AbortSignal.timeout(2500);
		let client: WebSocketConnection | undefined;
		try {
			await once(server, "listening", { signal });
			const connection = once(server, "connection", { signal });
			const socket: WebSocketConnection = new WebSocket(
				`ws://127.0.0.1:${server.address().port}`,
			);
			client = socket;
			const [connectionEvent] = await Promise.all([
				connection,
				once(socket, "open", { signal }),
			]);
			const [peer] = connectionEvent as [WebSocketConnection];
			const message = once(peer, "message", { signal });
			socket.send("synthetic nutrition update");
			expect(String((await message)[0])).toBe("synthetic nutrition update");
			const pong = once(socket, "pong", { signal });
			socket.ping("bounded-probe");
			expect(String((await pong)[0])).toBe("bounded-probe");
			const closed = once(socket, "close", { signal });
			socket.close(1000, "complete");
			expect((await closed)[0]).toBe(1000);
		} finally {
			client?.terminate();
			for (const peer of server.clients) peer.terminate();
			const closed = once(server, "close", {
				signal: AbortSignal.timeout(1000),
			});
			server.close();
			await closed;
		}
	});
});
