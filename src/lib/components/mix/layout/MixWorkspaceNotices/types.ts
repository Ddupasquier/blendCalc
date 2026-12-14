export type MixWorkspaceNoticesProps = {
	/** Why the account's saved ingredient lists could not be loaded, if they could not. */
	listsLoadError: string;
	/** An account is finishing the save of a draft it started as a guest. */
	importingGuestDraft: boolean;
	recoveryError: string;
	draftSaveError: string;
	layoutSaveError: string;
};
