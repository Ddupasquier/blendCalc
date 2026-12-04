import type { FirstMixProgress } from "$lib/utils/tutorial/firstMixProgress.svelte";
export type TutorialOverlayProps = {
	open?: boolean;
	mode?: "onboarding" | "replay" | "help";
	guest?: boolean;
	progress: FirstMixProgress;
	onNavigate: (href: string) => void | Promise<void>;
	onFinish: () => boolean | Promise<boolean>;
	onReplay?: () => void | Promise<void>;
};
