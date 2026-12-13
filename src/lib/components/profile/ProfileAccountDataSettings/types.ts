export type ProfileAccountDataSettingsProps = {
	/** Id of the sheet the download launcher opens. */
	exportControls: string;
	/** Id of the sheet the deletion launcher opens. */
	deletionControls: string;
	onOpenExport: () => void;
	onOpenDeletion: () => void;
};
