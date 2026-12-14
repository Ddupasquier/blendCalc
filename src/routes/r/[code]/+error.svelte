<script lang="ts">
	import { page } from "$app/state";
	import PublicErrorPage from "$lib/components/public/PublicErrorPage/PublicErrorPage.svelte";
	import {
		getAppIssueMessage,
		getAppIssueTitle,
		getDefaultAppIssueCode,
		isAppIssueCode,
		normalizeAppIssueParams,
	} from "$lib/utils/errors/appIssues";

	// An unknown code, a turned-off link and a blocked owner look the same to a visitor.
	const issue = $derived.by(() => {
		if (page.status === 404) {
			return {
				title: "This recipe link isn’t available",
				message:
					"The person who shared it may have turned the link off, or the address may be incomplete. Ask them for a new link, or make a recipe of your own.",
			};
		}
		const code = isAppIssueCode(page.error?.code)
			? page.error.code
			: getDefaultAppIssueCode(page.status);
		return {
			title: getAppIssueTitle(code),
			message: getAppIssueMessage(
				code,
				normalizeAppIssueParams(page.error?.params),
			),
		};
	});
</script>

<PublicErrorPage title={issue.title} message={issue.message} />
