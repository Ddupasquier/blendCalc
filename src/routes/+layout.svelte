<script lang="ts">
	import {
		ADVERTISING_SESSION_CONTEXT,
		createAdvertisingSession,
	} from "$lib/utils/advertising/advertisingSession.svelte";
	import { browser, dev } from "$app/env";
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import { onMount, setContext, tick } from "svelte";
	import "../app.scss";
	import AppHeader from "$lib/components/app/AppHeader/AppHeader.svelte";
	import DailyWelcome from "$lib/components/app/DailyWelcome/DailyWelcome.svelte";
	import TabNavigation from "$lib/components/app/TabNavigation/TabNavigation.svelte";
	import TutorialOverlay from "$lib/components/app/TutorialOverlay/TutorialOverlay.svelte";
	import ThemeSynchronizer from "$lib/components/app/ThemeSynchronizer/ThemeSynchronizer.svelte";
	import {
		APP_DESCRIPTION,
		APP_SOCIAL_PREVIEW_ALT,
		APP_SOCIAL_PREVIEW_URL,
	} from "$lib/config/brand";
	import { APP_BUILD_VERSION, APP_VERSION } from "$lib/config/version";
	import { LIGHT_THEME_COLOR } from "$lib/utils/theme/themePreference";
	import {
		getAppDocumentTitle,
		getCanonicalAppUrl,
	} from "$lib/config/pageMetadata";
	import {
		getSearchRobotsDirective,
		isIndexablePublicPath,
		PUBLIC_ORGANIZATION_STRUCTURED_DATA_JSON,
	} from "$lib/config/searchDiscovery";
	import {
		clearObsoleteAppStorage,
		setActiveStorageUserId,
	} from "$lib/utils/storage/client/storageScope";
	import {
		FIRST_MIX_CONTEXT,
		createFirstMixProgress,
	} from "$lib/utils/tutorial/firstMixProgress.svelte";
	import { saveTutorialCompletion } from "$lib/utils/tutorial/tutorialClient";
	import { navigateShallowRoute } from "$lib/utils/navigation/shallowRouteNavigation";
	import { SHALLOW_ROUTE_PAGE_STATE_KEYS } from "$lib/utils/navigation/shallowRouteState";
	import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
	import { configureNutritionCompletenessCatalog } from "$lib/utils/food/quality/nutritionCompletenessCatalog";
	import { configureAppReferenceCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
	import { mountVercelObservability } from "$lib/utils/analytics/vercelObservability";
	import type { AppLayoutProps } from "./types";

	onMount(() => mountVercelObservability({ browser, dev }));

	onMount(() => {
		document.documentElement.dataset.appReady = "true";
		return () => {
			delete document.documentElement.dataset.appReady;
		};
	});

	let { children, data }: AppLayoutProps = $props();
	let mainElement = $state<HTMLElement | null>(null);
	const firstMixProgress = createFirstMixProgress();
	setContext(FIRST_MIX_CONTEXT, firstMixProgress);
	const advertisingSession = createAdvertisingSession();
	setContext(ADVERTISING_SESSION_CONTEXT, advertisingSession);
	onMount(() => advertisingSession.mount());
	$effect(() => {
		advertisingSession.update(
			data.advertising?.configuration ?? { mode: "disabled" },
			data.authUser?.id ?? data.storageUserId ?? "",
			data.advertising?.eligibility ?? "unknown",
			tutorialVisible,
		);
		if (browser) advertisingSession.restoreUsage();
	});

	let tutorialOpen = $state(page.url.pathname === "/profile/tutorial");
	let tutorialUserId = $state<string | null>(null);
	let tutorialMode = $state<"onboarding" | "replay">(
		page.url.pathname === "/profile/tutorial" ? "replay" : "onboarding",
	);
	let tutorialReplayActive = $state(page.url.pathname === "/profile/tutorial");
	const appViewShellRoute = $derived(
		Boolean(data.authUser) &&
			(page.url.pathname === "/mix" ||
				page.url.pathname.startsWith("/mix/") ||
				page.url.pathname === "/ingredients/fridge" ||
				page.url.pathname.startsWith("/ingredients/fridge/") ||
				page.url.pathname === "/ingredients/shopping" ||
				page.url.pathname.startsWith("/ingredients/shopping/") ||
				page.url.pathname === "/saved" ||
				page.url.pathname.startsWith("/saved/") ||
				page.url.pathname === "/profile" ||
				page.url.pathname.startsWith("/profile/")),
	);
	const tutorialRouteOpen = $derived(page.url.pathname === "/profile/tutorial");
	const tutorialVisible = $derived(
		Boolean(data.authUser) &&
			appViewShellRoute &&
			(tutorialOpen || tutorialRouteOpen),
	);
	$effect(() => {
		firstMixProgress.state.active = tutorialVisible;
	});
	const documentTitle = $derived(
		getAppDocumentTitle(page.url, null, page.status),
	);
	const canonicalUrl = $derived(
		page.status < 400 ? getCanonicalAppUrl(page.url) : null,
	);
	const searchRobotsDirective = $derived(
		getSearchRobotsDirective(page.url.pathname, page.status),
	);
	const isIndexablePublicPage = $derived(
		page.status < 400 && isIndexablePublicPath(page.url.pathname),
	);

	$effect.pre(() => {
		configureServingMeasureCatalog(data.servingMeasureCatalog);
		configureNutritionCompletenessCatalog(data.nutritionCompletenessCatalog);
		configureAppReferenceCatalog(data.appReferenceCatalog);
	});

	const navigateTutorial = async (href: string) => {
		if (
			(page.url.pathname === "/mix" || page.url.pathname.startsWith("/mix/")) &&
			(href === "/mix" || href.startsWith("/mix/"))
		) {
			// Keep the live draft while cloud persistence is still in flight.
			navigateShallowRoute({
				href,
				pageState: page.state,
				routeStateKey: SHALLOW_ROUTE_PAGE_STATE_KEYS.mix,
				replace: true,
			});
			return;
		}
		await goto(href, {
			replace: true,
			reset: false,
		});
	};

	const finishTutorial = async () => {
		if (!data.authUser) return false;

		if (tutorialMode === "replay") {
			tutorialOpen = false;
			await goto("/profile", { replace: true });
			return true;
		}

		const saved = await saveTutorialCompletion();
		if (!saved) return false;
		tutorialOpen = false;
		await tick();
		mainElement?.focus({ preventScroll: true });
		return true;
	};

	$effect.pre(() => {
		const nextUserId = data.authUser?.id ?? null;
		if (nextUserId === tutorialUserId) return;

		tutorialUserId = nextUserId;
		firstMixProgress.reset();
		if (tutorialRouteOpen) {
			tutorialMode = "replay";
			tutorialReplayActive = true;
			tutorialOpen = true;
		} else {
			tutorialMode = "onboarding";
			tutorialOpen = data.authUser?.showTutorial ?? false;
		}
	});

	$effect(() => {
		if (tutorialRouteOpen && !tutorialReplayActive) {
			tutorialReplayActive = true;
			firstMixProgress.reset();
			tutorialMode = "replay";
			tutorialOpen = true;
		} else if (!tutorialRouteOpen && !tutorialOpen) {
			tutorialReplayActive = false;
		}
	});

	$effect.pre(() => {
		setActiveStorageUserId(data.authUser?.id ?? data.storageUserId ?? null);
		if (data.authUser) {
			clearObsoleteAppStorage();
		}
	});
</script>

<svelte:head>
	<title>{documentTitle}</title>
	<meta name="description" content={APP_DESCRIPTION} />
	<meta name="theme-color" content={LIGHT_THEME_COLOR} />
	<meta name="application-version" content={APP_VERSION} />
	<meta name="application-build" content={APP_BUILD_VERSION} />
	<meta name="robots" content={searchRobotsDirective} />
	<link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.ico" />
	<link rel="shortcut icon" href="/favicon.ico" />
	{#if canonicalUrl}
		<link rel="canonical" href={canonicalUrl} />
	{/if}
	{#if isIndexablePublicPage}
		<meta property="og:type" content="website" />
		<meta property="og:url" content={canonicalUrl} />
		<meta property="og:title" content={documentTitle} />
		<meta property="og:description" content={APP_DESCRIPTION} />
		<meta property="og:image" content={APP_SOCIAL_PREVIEW_URL} />
		<meta property="og:image:type" content="image/png" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta property="og:image:alt" content={APP_SOCIAL_PREVIEW_ALT} />
		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:title" content={documentTitle} />
		<meta name="twitter:description" content={APP_DESCRIPTION} />
		<meta name="twitter:image" content={APP_SOCIAL_PREVIEW_URL} />
		<meta name="twitter:image:alt" content={APP_SOCIAL_PREVIEW_ALT} />
		<svelte:element
			this={"script"}
			type="application/ld+json"
			data-search-identity="organization"
			>{PUBLIC_ORGANIZATION_STRUCTURED_DATA_JSON}</svelte:element
		>
	{/if}
</svelte:head>

<ThemeSynchronizer preference={data.themePreference} />

{#if data.authUser}
	<AppHeader
		displayName={data.authUser.displayName}
		avatarUrl={data.authUser.avatarUrl}
		avatarAltText={data.authUser.avatarAltText}
		role={data.authUser.role}
	/>
	<TabNavigation />
	{#if !tutorialVisible}
		<DailyWelcome userId={data.authUser.id} name={data.authUser.welcomeName} />
	{/if}
{/if}

<main
	bind:this={mainElement}
	tabindex="-1"
	class="app-main"
	class:app-main--guest={!data.authUser}
	class:app-main--authed={data.authUser}
	class:app-main--view-shell={appViewShellRoute}
	class:app-main--guided={tutorialVisible}
>
	<TutorialOverlay
		open={tutorialVisible}
		mode={tutorialMode}
		progress={firstMixProgress}
		onNavigate={navigateTutorial}
		onFinish={finishTutorial}
	/>
	{@render children()}
</main>
