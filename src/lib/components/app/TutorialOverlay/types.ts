import type { FirstMixProgress } from "$lib/utils/tutorial/firstMixProgress.svelte";
export type TutorialOverlayProps = {
	open?: boolean;
	mode?: "onboarding" | "replay";
	guest?: boolean;
	progress: FirstMixProgress;
	onNavigate: (href: string) => void | Promise<void>;
	onFinish: () => boolean | Promise<boolean>;
};
