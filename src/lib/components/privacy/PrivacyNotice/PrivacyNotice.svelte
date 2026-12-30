<script lang="ts">
	import { page } from "$app/state";
	import AdvertisingPrivacyChoices from "$lib/components/advertising/AdvertisingPrivacyChoices/AdvertisingPrivacyChoices.svelte";
	import LegalNoticeShell from "$lib/components/privacy/LegalNoticeShell/LegalNoticeShell.svelte";
	import { APP_NAME, MODERNCRAFT_CONTACT_EMAIL } from "$lib/config/brand";
</script>

<LegalNoticeShell>
	<header>
		<h1>Privacy &amp; advertising</h1>
		<p>Last updated December 29, 2026</p>
	</header>
	<p>
		{APP_NAME} is operated by ModernCraft LLC, Oregon. Contact
		<a href={`mailto:${MODERNCRAFT_CONTACT_EMAIL}`}
			>{MODERNCRAFT_CONTACT_EMAIL}</a
		> with privacy questions.
	</p>
	<p>
		{APP_NAME} helps you organize food, review nutrition and save recipes. This notice
		explains the information used to provide that service and the choices you can
		make.
	</p>
	<nav aria-label="Privacy sections">
		<a href="#information">Information we use</a>
		<a href="#services">Services and sharing</a>
		<a href="#storage">Cookies and browser storage</a>
		<a href="#advertising-choices">Advertising choices</a>
		<a href="#your-information">Your information and requests</a>
	</nav>
	<section aria-labelledby="information">
		<h2 id="information">Information we use</h2>
		<ul>
			<li>
				Account information, such as your email, sign-in identity, chosen name,
				optional bio and profile image, provides account access and your
				profile.
			</li>
			<li>
				Foods, lists, recipes, favorites, recipe drafts, nutrition goals and
				optional food preferences support the features you choose to use. Food
				preferences can reveal sensitive dietary or health-related information.
			</li>
			<li>
				Searches, barcodes and images you submit are processed to find or review
				food information. When you ask BlendCalc to read a nutrition label
				photo, the cropped photo is processed on our servers and can be sent to
				an AI service that reads the values. A front package photo you send with
				a product is also sent, with the product's name and brand, to an AI
				service that chooses how the photo is framed on food cards. Include only
				the food label or product you want reviewed.
			</li>
			<li>
				Technical information, including network addresses, request logs,
				browser and device information, page routes and performance
				measurements, helps operate, secure and improve the service.
			</li>
		</ul>
	</section>
	<section aria-labelledby="services">
		<h2 id="services">Services and sharing</h2>
		<p>
			Supabase provides account authentication, database and file storage.
			Vercel hosts the app and provides analytics and performance measurements.
			Resend delivers application email. Google sign-in and Cloudflare's sign-in
			protection process information when you use those features. Anthropic
			provides the AI model that reads a nutrition label photo when you use that
			feature and frames a front package photo you send with a product. It
			receives the cropped label photo, or a resized copy of the front photo
			with the product's name and brand, never your name or account details, and
			we delete our temporary label copy after the label is read. These services
			may receive technical information as part of handling requests.
		</p>
		<p>
			Food searches and barcode lookups may contact food-data providers such as
			USDA and Open Food Facts through our servers. When you add a packaged food
			with a barcode, sharing it with the community catalog is on by default.
			Turn it off, or choose Save just for me, to keep it private. Shared
			product information may become public food data after review. Private
			saved lists, recipes and food preferences are separate from that public
			catalog. Do not put personal information in catalog submissions.
		</p>
		<p>
			You can calculate a recipe without an account. A label you add with a
			barcode is submitted for community review unless you turn that off; its
			product facts and package photos are retained for qualification and
			moderation independently of your temporary recipe. Submitting a product
			does not submit or save your recipe.
		</p>
		<p>
			Analytics and performance collection include page routes and limited
			interaction events. Query strings and URL fragments are removed before
			Vercel analytics and performance URLs are sent. Security and operational
			logs are separate from advertising.
		</p>
		<p>
			Information may be processed in countries other than your own by these
			service providers. Access can also be necessary for support, moderation,
			security or legal obligations.
		</p>
	</section>
	<section aria-labelledby="storage">
		<h2 id="storage">Cookies and browser storage</h2>
		<p>
			Sign-in cookies keep your session working. A theme cookie and browser
			storage remember appearance, device preferences and temporary app state.
			Account-specific drafts are separated between signed-in accounts. Clearing
			browser storage can remove local drafts and preferences; your saved
			account data is stored separately.
		</p>
		<p>
			A signed-out recipe can be recovered temporarily in this browser after a
			refresh or through sign-in. Recovery expires after 24 hours; an expired
			draft is removed the next time the calculator checks it. Clear all
			ingredients removes that recovery draft. Permanent recipe saving requires
			an account. A cookie that only says a signed-out recipe is in progress
			lets the calculator open on the right screen; it holds none of the recipe
			and expires after 30 days. A browser identifier and limited server-side
			usage record enforce the one-use guest barcode trial. Clearing site data
			can reset browser-level state; it does not remove product evidence already
			submitted for review.
		</p>
		<p>
			The advertising-block preference below stores only your browser's choice;
			it contains no account identifier, food history or health information.
			This choice is separate from sign-in, security, app analytics and saved
			account data.
		</p>
	</section>
	<AdvertisingPrivacyChoices />
	<section aria-labelledby="advertising">
		<h2 id="advertising">Google advertising</h2>
		<p>
			{#if page.data.advertising?.configuration.mode !== "google"}Google ads are
				currently off.{/if}
			When advertising is enabled, Google and its advertising partners may use cookies,
			web beacons, IP addresses and other identifiers to deliver, measure and, where
			permitted, personalize ads. We will not send your saved recipes, food preferences
			or health-related details as advertising targeting data. Google and participating
			advertising partners may use advertising cookies to select ads based on visits
			to blendCalc and other websites. The applicable consent controls identify the
			participating vendors and available choices.
		</p>
		<p>
			A separate consent message will provide the applicable advertising choices
			before ads can be requested. Turning off the block above cannot replace
			that consent. You can return here at any time to block advertising.
		</p>
		<p>
			Read <a href="https://business.safety.google/privacy/"
				>how Google uses information</a
			>
			and review
			<a href="https://myadcenter.google.com/"
				>Google's ad personalization controls</a
			>. You can also opt out of some third-party vendors’ use of cookies for
			personalized advertising at
			<a href="https://www.aboutads.info/">www.aboutads.info</a>.
		</p>
	</section>
	<section aria-labelledby="your-information">
		<h2 id="your-information">Your information and requests</h2>
		<p>
			You can edit your profile, preferences, saved foods and recipes in the
			app. Profile offers <strong>Download account data</strong>, which gives
			you a copy of your profile and profile image, preferences, saved recipes,
			custom foods, lists, recipe goals and product submissions as one file once
			an hour. We build the file when you ask and do not keep or email it.
			Profile also offers
			<strong>Delete account data</strong>, which immediately deletes your
			profile, lists, custom foods, saved recipes, recipe goals, preferences and
			private images, and signs out every device. Your sign-in stays so you can
			return to an empty account. Contact
			<a href={`mailto:${MODERNCRAFT_CONTACT_EMAIL}`}
				>{MODERNCRAFT_CONTACT_EMAIL}</a
			>
			to request access or correction of account information, to remove the sign-in
			itself, or to ask a privacy question. We may need to verify account ownership
			before acting. Available rights depend on your location.
		</p>
		<p>
			Products, photos and reports you shared with the community stay in the
			shared catalog without your name. Security, moderation, consent and backup
			records may need to remain after a deletion for operational or legal
			reasons. Signing out or clearing browser storage does not delete your
			account data.
		</p>
		<p>
			Promotional email is optional and has separate preferences in Profile.
			Advertising choices do not subscribe you to email. Important account and
			security messages are handled separately.
		</p>
		<p>
			If our data use changes, we will update this notice and its date, and ask
			for any new consent that is needed before the changed advertising use.
		</p>
	</section>
</LegalNoticeShell>
