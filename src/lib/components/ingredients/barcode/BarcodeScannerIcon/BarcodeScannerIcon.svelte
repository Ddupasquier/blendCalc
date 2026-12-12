<script lang="ts">
	import Barcode from "$lib/assets/icons/Barcode/Barcode.svelte";
</script>

<span class="barcode-scanner" aria-hidden="true">
	<Barcode class="barcode-scanner__bars" />
</span>

<style lang="scss">
	@use "./BarcodeScannerIcon.scss";
</style>
