import type { AppRole } from "$lib/utils/moderation/moderation";

export type AppHeaderProps = {
	displayName: string;
	avatarUrl?: string | null;
	avatarAltText?: string | null;
	role?: AppRole | null;
	guest?: boolean;
	onHelp?: () => void;
};
