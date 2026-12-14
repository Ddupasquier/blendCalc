import type { FavoriteKind, FavoriteState } from "$lib/utils/favorites/types";
export type FavoriteButtonProps = {
	kind: FavoriteKind;
	targetId: string;
	name: string;
	initialState?: FavoriteState;
	disabled?: boolean;
	/** icon: a round button; labelled: icon and text; menu: a sheet row. */
	presentation?: "icon" | "labelled" | "menu";
};

export type FavoriteRequestOptions = RequestInit;
