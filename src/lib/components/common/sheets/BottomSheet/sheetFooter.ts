/**
 * Moves an element into the footer of the bottom sheet that contains it, so it
 * stays in view below the scrolling content without covering any of it. Outside
 * a bottom sheet the element stays where it was rendered.
 */
export const sheetFooter = (node: HTMLElement) => {
	const footer = node
		.closest(".bottom-sheet")
		?.querySelector<HTMLElement>(":scope > [data-sheet-footer]");
	if (!footer) return;

	footer.append(node);
	node.dataset.sheetDocked = "";

	return {
		destroy() {
			node.remove();
		},
	};
};
