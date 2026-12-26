<script lang="ts">
	import { goto } from "$app/navigation";
	import Check from "$lib/assets/icons/Check/Check.svelte";
	import Copy from "$lib/assets/icons/Copy/Copy.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import TextField from "$lib/components/common/forms/TextField/TextField.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import { sheetFooter } from "$lib/components/common/sheets/BottomSheet/sheetFooter";
	import { normalizeBarcode } from "$lib/utils/barcode/barcode";
	import {
		createUserFacingIssueError,
		getUserFacingErrorMessage,
		readAppIssuePayload,
		UserFacingError,
	} from "$lib/utils/errors/userFacingErrors";
	import {
		CATALOG_PRODUCT_DELETED_SEARCH_PARAM,
		CATALOG_PRODUCT_DELETED_SEARCH_VALUE,
		type CatalogProductPurgeResponse,
	} from "$lib/utils/moderation/catalogProductPurge";
	import type { CatalogProductDeletionProps } from "./types";

	let { productName, barcode }: CatalogProductDeletionProps = $props();

	const COPY_CONFIRMATION_DURATION_MS = 2000;
	const DATA_OPERATIONS_PATH = "/profile/privileged-tools/data-operations";
	const dialogId = $props.id();

	let open = $state(false);
	let confirmationBarcode = $state("");
	let busy = $state(false);
	let error = $state("");
	let copyOutcome = $state<"idle" | "copied" | "failed">("idle");
	let launcherElement = $state<HTMLButtonElement | null>(null);
	let copyConfirmationTimer: ReturnType<typeof setTimeout> | undefined;

	const normalizedBarcode = $derived(normalizeBarcode(barcode));
	const confirmed = $derived(
		normalizedBarcode !== null &&
			normalizeBarcode(confirmationBarcode) === normalizedBarcode,
	);

	$effect(() => () => clearTimeout(copyConfirmationTimer));

	const openDialog = () => {
		confirmationBarcode = "";
		error = "";
		copyOutcome = "idle";
		open = true;
	};

	const closeDialog = () => {
		if (busy) return;
		open = false;
	};

	const copyBarcode = async () => {
		clearTimeout(copyConfirmationTimer);
		try {
			await navigator.clipboard.writeText(barcode);
			copyOutcome = "copied";
			copyConfirmationTimer = setTimeout(
				() => (copyOutcome = "idle"),
				COPY_CONFIRMATION_DURATION_MS,
			);
		} catch {
			copyOutcome = "failed";
		}
	};

	const readDeletionFailure = (payload: unknown) => {
		const issue = readAppIssuePayload(payload);
		if (issue) return createUserFacingIssueError(issue.code, issue.params);
		const message =
			payload && typeof payload === "object"
				? Reflect.get(payload, "message")
				: null;
		return typeof message === "string" && message.trim()
			? new UserFacingError(message.trim())
			: new Error("The product deletion response was incomplete.");
	};

	const deleteProduct = async () => {
		if (!confirmed || busy) return;
		busy = true;
		error = "";
		try {
			const response = await fetch("/api/moderation/product-purge", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ barcode, confirmationBarcode }),
			});
			const payload = (await response
				.json()
				.catch(() => null)) as Partial<CatalogProductPurgeResponse> | null;
			if (!response.ok || !payload?.result) {
				throw readDeletionFailure(payload);
			}
			open = false;
			await goto(
				`${DATA_OPERATIONS_PATH}?${CATALOG_PRODUCT_DELETED_SEARCH_PARAM}=${CATALOG_PRODUCT_DELETED_SEARCH_VALUE}`,
				{ replace: true },
			);
		} catch (requestError) {
			error = getUserFacingErrorMessage(requestError, {
				fallback:
					"The product could not be deleted. Refresh the page to check whether it is still in the catalog before trying again.",
				network:
					"The deletion could not reach blendCalc. Check your connection, then refresh the page before trying again.",
			});
		} finally {
			busy = false;
		}
	};
</script>

<section
	class="catalog-product-deletion"
	aria-labelledby={`${dialogId}-card-title`}
>
	<h2 id={`${dialogId}-card-title`}>Remove from the catalog</h2>
	<p>
		Deleting removes this product from the shared catalog. People’s own foods,
		lists and saved recipes keep their copies.
	</p>
	<div>
		<RoundedActionButton
			bind:element={launcherElement}
			variant="neutral"
			onclick={openDialog}
		>
			Delete product…
		</RoundedActionButton>
	</div>
</section>

<BottomSheet
	id={`${dialogId}-dialog`}
	{open}
	title={`Delete ${productName}?`}
	titleId={`${dialogId}-dialog-title`}
	desktopDialog
	compactDesktopDialog
	returnFocusTarget={() => launcherElement}
	onClose={closeDialog}
>
	<div class="catalog-product-deletion__dialog">
		<p>
			This removes the product from the shared catalog, with its provider
			records, photos and review history. It can’t be undone.
		</p>
		<ul>
			<li>People’s own foods, lists and saved recipes keep their copies.</li>
			<li>Scanning this barcode will look it up again as a new product.</li>
		</ul>

		<div class="catalog-product-deletion__barcode">
			<p>
				<span>Barcode</span>
				<strong>{barcode}</strong>
			</p>
			<RoundedActionButton
				variant="neutral"
				disabled={busy}
				ariaLabel={copyOutcome === "copied" ? "Barcode copied" : "Copy barcode"}
				onclick={() => void copyBarcode()}
			>
				{#if copyOutcome === "copied"}
					<Check size={17} />
					<span>Copied</span>
				{:else}
					<Copy size={17} />
					<span>Copy</span>
				{/if}
			</RoundedActionButton>
		</div>
		<span class="catalog-product-deletion__announcement" role="status">
			{copyOutcome === "copied" ? "Barcode copied." : ""}
		</span>
		{#if copyOutcome === "failed"}
			<StatusMessage
				tone="warning"
				message="Copying didn’t work here. Select the barcode, or type it below."
			/>
		{/if}

		<TextField
			id={`${dialogId}-confirmation`}
			label="Paste or type the barcode to confirm"
			value={confirmationBarcode}
			inputmode="numeric"
			autocomplete="off"
			disabled={busy}
			oninput={(event) => {
				confirmationBarcode = event.currentTarget.value;
				error = "";
			}}
			onkeydown={(event) => {
				if (event.key === "Enter") void deleteProduct();
			}}
		/>

		{#if error}
			<StatusMessage tone="danger" message={error} />
		{/if}

		<div class="catalog-product-deletion__actions" use:sheetFooter>
			<RoundedActionButton
				variant="neutral"
				disabled={busy}
				onclick={closeDialog}
			>
				Cancel
			</RoundedActionButton>
			<RoundedActionButton
				variant="danger"
				{busy}
				disabled={!confirmed || busy}
				onclick={() => void deleteProduct()}
			>
				Delete product
			</RoundedActionButton>
		</div>
	</div>
</BottomSheet>

<style lang="scss">
	@use "./CatalogProductDeletion.scss";
</style>
