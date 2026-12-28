<script lang="ts">
	import X from "$lib/assets/icons/X/X.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import SheetBase from "$lib/components/common/sheets/SheetBase/SheetBase.svelte";
	import type { BottomSheetProps } from "./types";

	let {
		id,
		open,
		title,
		titleId = "bottom-sheet-title",
		label = title,
		aboveNav = true,
		fill = false,
		comfortable = false,
		desktopDialog = false,
		compactDesktopDialog = false,
		desktopSidePanel = false,
		returnFocusTarget,
		titleAccessory,
		children,
		onClose,
	}: BottomSheetProps = $props();
</script>

<SheetBase
	{id}
	{open}
	placement="bottom"
	label={title ? undefined : label}
	labelledby={title ? titleId : undefined}
	{aboveNav}
	{fill}
	{comfortable}
	{desktopDialog}
	{compactDesktopDialog}
	{desktopSidePanel}
	{returnFocusTarget}
	{onClose}
>
	<div class="bottom-sheet">
		<div class="bottom-sheet__chrome">
			<!-- The handle is a pointer shortcut; keyboards and assistive technology
			     use the labelled Close sheet button in the header. -->
			<button
				class="bottom-sheet__handle"
				type="button"
				tabindex="-1"
				aria-hidden="true"
				onclick={onClose}
			>
				<span></span>
			</button>
			<div class="bottom-sheet__header">
				{#if title}
					<!-- Focus starts on the title, so a form sheet is announced without
					     raising a phone keyboard over its first field. -->
					<h2 id={titleId} tabindex="-1" data-dialog-initial-focus>
						{title}
					</h2>
				{/if}
				{#if titleAccessory}
					<div class="bottom-sheet__title-accessory">
						{@render titleAccessory()}
					</div>
				{/if}
				<CircleIconButton
					class="bottom-sheet__close"
					label="Close sheet"
					variant="soft"
					size="small"
					onclick={onClose}
				>
					<X size={16} strokeWidth={2.7} />
				</CircleIconButton>
			</div>
		</div>
		<div class="bottom-sheet__content">
			{@render children()}
		</div>
		<div class="bottom-sheet__footer" data-sheet-footer></div>
	</div>
</SheetBase>

<style lang="scss">
	@use "./BottomSheet.scss";
</style>
