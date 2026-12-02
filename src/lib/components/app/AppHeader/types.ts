export type AppHeaderProps = {
	displayName: string;
	avatarUrl?: string | null;
	avatarAltText?: string | null;
	role?: string | null;
	guest?: boolean;
	onHelp?: () => void;
};
