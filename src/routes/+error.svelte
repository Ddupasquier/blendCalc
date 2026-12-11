<script lang="ts">
	import { page } from "$app/state";
	import AppError from "$lib/components/app/AppError/AppError.svelte";
	import PublicErrorPage from "$lib/components/public/PublicErrorPage/PublicErrorPage.svelte";
	import {
		getAppIssueMessage,
		getAppIssueTitle,
		getDefaultAppIssueCode,
		isAppIssueCode,
		normalizeAppIssueParams,
	} from "$lib/utils/errors/appIssues";

	const issue = $derived.by(() => {
		const code = isAppIssueCode(page.error?.code)
			? page.error.code
			: getDefaultAppIssueCode(page.status);
		const params = normalizeAppIssueParams(page.error?.params);
		return {
			title: getAppIssueTitle(code),
			message: getAppIssueMessage(code, params),
		};
	});
	// Signed-out visitors outside the calculator have no app chrome to recover with.
	const publicVisitor = $derived(
		!page.data.authUser &&
			page.url.pathname !== "/mix" &&
			!page.url.pathname.startsWith("/mix/"),
	);
</script>

{#if publicVisitor}
	<PublicErrorPage title={issue.title} message={issue.message} />
{:else}
	<AppError title={issue.title} message={issue.message} />
{/if}
