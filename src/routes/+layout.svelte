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
	import GuestCalculatorHelp from "$lib/components/app/GuestCalculatorHelp/GuestCalculatorHelp.svelte";
	import TutorialOverlay from "$lib/components/app/TutorialOverlay/TutorialOverlay.svelte";
	import ThemeSynchronizer from "$lib/components/app/ThemeSynchronizer/ThemeSynchronizer.svelte";
	import {
		APP_FAVICON_URL,
		APP_SOCIAL_PREVIEW_ALT,
		APP_SOCIAL_PREVIEW_URL,
	} from "$lib/config/brand";
	import { APP_BUILD_VERSION, APP_VERSION } from "$lib/config/version";
	import { LIGHT_THEME_COLOR } from "$lib/utils/theme/themePreference";
	import {
		getAppDocumentDescription,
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
	import {
		LAST_WORKSPACE_COOKIE_NAME,
		LAST_WORKSPACE_COOKIE_MAX_AGE_SECONDS,
		serializeLastWorkspaceRoute,
	} from "$lib/utils/navigation/lastWorkspaceRoute";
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
	const prepareRouteIdentity = (userId: string | null) => {
		if (browser) {
			// The keyed route reads its temporary state during initialization.
			// Select its scope before constructing that child, including explicit guests.
			setActiveStorageUserId(userId);
			if (userId) clearObsoleteAppStorage();
		}
		return userId ?? "guest";
	};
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
	let tutorialMode = $state<"onboarding" | "replay" | "help">(
		page.url.pathname === "/profile/tutorial" ? "replay" : "onboarding",
	);
	let tutorialReplayActive = $state(page.url.pathname === "/profile/tutorial");
	const calculatorRoute = $derived(
		page.url.pathname === "/mix" || page.url.pathname.startsWith("/mix/"),
	);
	// The guest calculator is one scrolling page with its own header links.
	let guestHelpOpen = $state(false);
	const appViewShellRoute = $derived(
		Boolean(data.authUser) &&
			(calculatorRoute ||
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
		appViewShellRoute && (tutorialOpen || tutorialRouteOpen),
	);
	$effect(() => {
		firstMixProgress.state.active = tutorialVisible;
		firstMixProgress.state.lessonActive =
			tutorialVisible && tutorialMode !== "help";
	});
	const documentTitle = $derived(
		getAppDocumentTitle(page.url, null, page.status),
	);
	const documentDescription = $derived(
		getAppDocumentDescription(page.url.pathname),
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
		if (tutorialMode === "help") {
			tutorialOpen = false;
			firstMixProgress.state.active = false;
			await tick();
			mainElement?.focus({ preventScroll: true });
			return true;
		}
		if (tutorialMode === "replay") {
			tutorialOpen = false;
			firstMixProgress.state.active = false;
			if (tutorialRouteOpen) await navigateTutorial("/mix");
			await tick();
			mainElement?.focus({ preventScroll: true });
			return true;
		}

		const saved = await saveTutorialCompletion();
		if (!saved) return false;
		tutorialOpen = false;
		await tick();
		mainElement?.focus({ preventScroll: true });
		return true;
	};
	const replayRecipeGuide = async () => {
		firstMixProgress.reset({ preserveIngredients: calculatorRoute });
		tutorialMode = "replay";
		firstMixProgress.state.lessonActive = true;
		tutorialReplayActive = true;
		tutorialOpen = true;
		try {
			await navigateTutorial("/mix");
			firstMixProgress.requestFocus();
			await tick();
			document.getElementById("first-mix-title")?.focus();
			return true;
		} catch {
			firstMixProgress.state.guideError =
				"The recipe workspace could not open. Your work is still here. Try Help again.";
			return false;
		}
	};
	const openRecipeHelp = async () => {
		tutorialMode = "help";
		tutorialOpen = true;
		tutorialReplayActive = true;
		try {
			await navigateTutorial("/mix");
			firstMixProgress.requestFocus();
			await tick();
			document.getElementById("first-mix-title")?.focus();
			return true;
		} catch {
			firstMixProgress.state.guideError =
				"Help could not open the recipe workspace. Your work is still here. Try again.";
			return false;
		}
	};

	$effect.pre(() => {
		const nextUserId = data.authUser?.id ?? data.storageUserId ?? "guest";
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
			void navigateTutorial("/mix").catch(() => {
				firstMixProgress.state.guideError =
					"The recipe workspace could not open. Try Help again.";
			});
		} else if (!tutorialRouteOpen && !tutorialOpen) {
			tutorialReplayActive = false;
		}
	});
	$effect(() => {
		if (!browser || !data.authUser) return;
		const value = serializeLastWorkspaceRoute(
			data.authUser.id,
			page.url.pathname,
		);
		if (!value) return;
		try {
			document.cookie = `${LAST_WORKSPACE_COOKIE_NAME}=${value}; Path=/; Max-Age=${LAST_WORKSPACE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${page.url.protocol === "https:" ? "; Secure" : ""}`;
		} catch {
			// Optional navigation continuity must not block the active workspace.
		}
	});
	onMount(() => {
		const unregisterHelp =
			firstMixProgress.registerHelpHandler(replayRecipeGuide);
		if (tutorialRouteOpen) void replayRecipeGuide();
		return unregisterHelp;
	});
</script>

<svelte:head>
	<title>{documentTitle}</title>
	<meta name="description" content={documentDescription} />
	<meta name="theme-color" content={LIGHT_THEME_COLOR} />
	<meta name="application-version" content={APP_VERSION} />
	<meta name="application-build" content={APP_BUILD_VERSION} />
	<meta name="robots" content={searchRobotsDirective} />
	<link rel="icon" type="image/svg+xml" sizes="any" href={APP_FAVICON_URL} />
	<link rel="shortcut icon" href={APP_FAVICON_URL} />
	{#if canonicalUrl}
		<link rel="canonical" href={canonicalUrl} />
	{/if}
	{#if isIndexablePublicPage}
		<meta property="og:type" content="website" />
		<meta property="og:url" content={canonicalUrl} />
		<meta property="og:title" content={documentTitle} />
		<meta property="og:description" content={documentDescription} />
		<meta property="og:image" content={APP_SOCIAL_PREVIEW_URL} />
		<meta property="og:image:type" content="image/png" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta property="og:image:alt" content={APP_SOCIAL_PREVIEW_ALT} />
		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:title" content={documentTitle} />
		<meta name="twitter:description" content={documentDescription} />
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

{#if data.authUser || calculatorRoute}
	<AppHeader
		displayName={data.authUser?.displayName ?? "Guest"}
		avatarUrl={data.authUser?.avatarUrl}
		avatarAltText={data.authUser?.avatarAltText}
		role={data.authUser?.role}
		guest={!data.authUser}
		onHelp={() => {
			if (data.authUser) void openRecipeHelp();
			else guestHelpOpen = true;
		}}
	/>
	{#if data.authUser}
		<TabNavigation onHelp={() => void openRecipeHelp()} />
		{#if !tutorialVisible}
			<DailyWelcome
				userId={data.authUser.id}
				name={data.authUser.welcomeName}
			/>
		{/if}
	{:else}
		<GuestCalculatorHelp
			open={guestHelpOpen}
			onClose={() => (guestHelpOpen = false)}
		/>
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
		onReplay={async () => {
			await replayRecipeGuide();
		}}
	/>
	{#key prepareRouteIdentity(data.authUser?.id ?? data.storageUserId ?? null)}
		{@render children()}
	{/key}
</main>
