<script lang="ts">
	import { page } from "$app/state";
	import ProductSafetyAlerts from "$lib/components/ingredients/nutrition/ProductSafetyAlerts/ProductSafetyAlerts.svelte";
	import {
		buildIngredientRouteHref,
		getActiveIngredientRouteUrl,
		getIngredientRouteState,
		INGREDIENT_ROUTE_MODALS,
	} from "$lib/utils/ingredients/ingredientRouteState";
	import { navigateShallowRoute } from "$lib/utils/navigation/shallowRouteNavigation";
	import { SHALLOW_ROUTE_PAGE_STATE_KEYS } from "$lib/utils/navigation/shallowRouteState";
	import type { IngredientProductSafetyAlertsProps } from "./types";

	let { food, alerts }: IngredientProductSafetyAlertsProps = $props();

	const ingredientPageUrl = $derived.by(() => {
		if (page.url?.href) return new URL(page.url.href);
		if (typeof window !== "undefined") return new URL(window.location.href);
		return new URL("https://blendcalc.local/ingredients/fridge");
	});
	const activeIngredientRouteUrl = $derived.by(() => {
		try {
			return getActiveIngredientRouteUrl(
				ingredientPageUrl,
				page.state.ingredientRouteHref,
			);
		} catch {
			return ingredientPageUrl;
		}
	});
	const informationSheetOpen = $derived(
		getIngredientRouteState(activeIngredientRouteUrl).modal ===
			INGREDIENT_ROUTE_MODALS.recallNotice,
	);

	const setInformationSheetOpen = (open: boolean) => {
		const href = buildIngredientRouteHref(activeIngredientRouteUrl, {
			modal: open ? INGREDIENT_ROUTE_MODALS.recallNotice : null,
		});
		navigateShallowRoute({
			href,
			pageState: page.state,
			routeStateKey: SHALLOW_ROUTE_PAGE_STATE_KEYS.ingredients,
			replace: !open,
		});
	};
</script>

<ProductSafetyAlerts
	{food}
	{alerts}
	{informationSheetOpen}
	onInformationSheetOpenChange={setInformationSheetOpen}
/>
