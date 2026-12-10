/**
 * Purpose: Give a Linux GitHub Actions runner a phone-like default font before
 * browser tests, so phone-layout assertions measure text the way Android does
 * instead of with DejaVu Sans, which is wider than any real device font.
 * Run: `node scripts/operations/quality/install_phone_fonts.mjs` from a CI
 * browser job after `npx playwright install --with-deps`.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const fontconfig = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
	<!-- The application font stack ends in system-ui and sans-serif; Roboto is
	     Android's system font and is metrically close to the iOS and macOS
	     system fonts the layouts are reviewed with. -->
	<alias binding="strong">
		<family>system-ui</family>
		<prefer><family>Roboto</family></prefer>
	</alias>
	<alias binding="strong">
		<family>sans-serif</family>
		<prefer><family>Roboto</family></prefer>
	</alias>
</fontconfig>
`;

const run = (command, args) => {
	const result = spawnSync(command, args, { stdio: "inherit" });
	if (result.status !== 0) {
		console.error(`${command} ${args.join(" ")} exited with ${result.status}`);
		process.exit(result.status ?? 1);
	}
};

if (process.platform !== "linux") {
	console.log("Phone-like fonts are only configured on Linux CI runners.");
	process.exit(0);
}
if (!process.env.GITHUB_ACTIONS) {
	console.error(
		"Refusing to change fonts outside GitHub Actions; this script edits the runner's font configuration.",
	);
	process.exit(1);
}

run("sudo", [
	"apt-get",
	"install",
	"-y",
	"--no-install-recommends",
	"fonts-roboto",
]);
const configurationDirectory = join(homedir(), ".config", "fontconfig");
mkdirSync(configurationDirectory, { recursive: true });
writeFileSync(join(configurationDirectory, "fonts.conf"), fontconfig);
run("fc-cache", ["-f"]);
for (const family of ["system-ui", "sans-serif"]) {
	const match = spawnSync("fc-match", [family], { encoding: "utf8" });
	console.log(`${family} -> ${match.stdout.trim()}`);
}
