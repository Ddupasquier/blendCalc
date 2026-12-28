import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const brandKit = "docs/assets/brand-kit";

/** Brand files that must live outside the kit, each an unchanged copy of one kit file. */
const kitCopies = [
	["src/lib/assets/favicon.svg", "3-app-icons/web/favicon.svg"],
	[
		"android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
		"3-app-icons/web/icon-192.png",
	],
	[
		"android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png",
		"3-app-icons/android/adaptive-foreground-432.png",
	],
	[
		"android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_monochrome.png",
		"3-app-icons/android/adaptive-monochrome-432.png",
	],
	[
		"ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png",
		"3-app-icons/iphone/AppIcon-1024.png",
	],
] as const;

describe("brand kit", () => {
	it("keeps every brand file copied outside the kit identical to its kit file", () => {
		for (const [copy, kitFile] of kitCopies)
			expect(readFileSync(copy), copy).toEqual(
				readFileSync(join(brandKit, kitFile)),
			);
	});

	it("shows the README banner straight from the kit", () => {
		const banner = `${brandKit}/8-github/blendCalc-github-banner-animated.gif`;

		expect(readFileSync("README.md", "utf8")).toContain(`<img src="${banner}"`);
		expect(existsSync(banner)).toBe(true);
	});
});
