<script lang="ts">
	import { onMount } from "svelte";
	import FruitIcon from "$lib/components/illustrations/fruit/FruitIcon/FruitIcon.svelte";
	import {
		advanceFloatingFruits,
		createFloatingFruits,
		type AnimationBounds,
		type FloatingFruit,
		type PlacementFocus,
	} from "$lib/utils/animation/floatingFruit";
	import type { FloatingFruitBackgroundProps } from "./types";

	let { focusElement }: FloatingFruitBackgroundProps = $props();
	let container: HTMLDivElement;
	let fruits = $state<FloatingFruit[]>([]);
	let bounds: AnimationBounds = { width: 0, height: 0 };
	let placementFocus: PlacementFocus | undefined;

	onMount(() => {
		const compactQuery = window.matchMedia("(max-width: 520px)");
		const reducedMotionQuery = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		);
		let animationFrame = 0;
		let setupFrame = 0;
		let resizeFrame = 0;
		let previousTimestamp = 0;
		let initializedCompact: boolean | undefined;

		const getPlacementFocus = (): PlacementFocus | undefined => {
			if (!focusElement) return undefined;
			const containerRect = container.getBoundingClientRect();
			const focusRect = focusElement.getBoundingClientRect();
			return {
				x: focusRect.left - containerRect.left,
				y: focusRect.top - containerRect.top,
				width: focusRect.width,
				height: focusRect.height,
			};
		};

		const initializeFruits = (force = false) => {
			bounds = {
				width: container.clientWidth,
				height: container.clientHeight,
			};
			placementFocus = getPlacementFocus();
			if (
				!force &&
				fruits.length > 0 &&
				initializedCompact === compactQuery.matches
			) {
				return;
			}
			fruits = createFloatingFruits(
				bounds,
				compactQuery.matches,
				placementFocus,
			);
			initializedCompact = compactQuery.matches;
		};

		const animate = (timestamp: number) => {
			if (previousTimestamp > 0) {
				advanceFloatingFruits(
					fruits,
					bounds,
					(timestamp - previousTimestamp) / 1000,
					placementFocus,
				);
			}
			previousTimestamp = timestamp;
			animationFrame = requestAnimationFrame(animate);
		};

		const startAnimation = () => {
			cancelAnimationFrame(animationFrame);
			previousTimestamp = 0;
			if (!reducedMotionQuery.matches) {
				animationFrame = requestAnimationFrame(animate);
			}
		};

		const handlePreferenceChange = () => {
			initializeFruits(true);
			startAnimation();
		};

		// Measure on the next frame instead of inside the observer callback.
		// Reading layout or replacing fruits while WebKit is still delivering
		// observations can resize an observed element in the same frame, which
		// WebKit reports as a ResizeObserver loop error.
		const resizeObserver = new ResizeObserver(() => {
			if (resizeFrame) return;
			resizeFrame = requestAnimationFrame(() => {
				resizeFrame = 0;
				initializeFruits();
			});
		});
		compactQuery.addEventListener("change", handlePreferenceChange);
		reducedMotionQuery.addEventListener("change", handlePreferenceChange);
		setupFrame = requestAnimationFrame(() => {
			initializeFruits(true);
			startAnimation();
			resizeObserver.observe(container);
			if (focusElement) resizeObserver.observe(focusElement);
		});

		return () => {
			cancelAnimationFrame(setupFrame);
			cancelAnimationFrame(resizeFrame);
			cancelAnimationFrame(animationFrame);
			resizeObserver.disconnect();
			compactQuery.removeEventListener("change", handlePreferenceChange);
			reducedMotionQuery.removeEventListener("change", handlePreferenceChange);
		};
	});
</script>

<div class="fruit-background" bind:this={container} aria-hidden="true">
	{#each fruits as fruit (fruit.id)}
		<div
			class="fruit"
			style:width={`${fruit.size}px`}
			style:height={`${fruit.size}px`}
			style:transform={`translate3d(${fruit.x}px, ${fruit.y}px, 0) rotate(${fruit.rotation}deg)`}
		>
			<FruitIcon name={fruit.name} />
		</div>
	{/each}
</div>

<style lang="scss">
	@use "./FloatingFruitBackground.scss";
</style>
