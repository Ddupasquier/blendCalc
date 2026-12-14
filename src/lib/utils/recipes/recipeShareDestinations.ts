import { APP_NAME } from "$lib/config/brand";

export type RecipeShareDestinationId =
	| "text"
	| "email"
	| "whatsapp"
	| "facebook"
	| "messenger"
	| "x"
	| "threads"
	| "bluesky"
	| "reddit"
	| "pinterest"
	| "linkedin"
	| "telegram";

export type RecipeShareDestination = {
	id: RecipeShareDestinationId;
	label: string;
	href: string;
	/** Sites open in a new tab; message, mail and app links use the device's handler. */
	opensInNewTab: boolean;
};

type RecipeShareDestinationInput = {
	url: string;
	title: string;
	/** Messenger's share link only opens its phone app, so phones alone offer it. */
	includeMessenger: boolean;
};

const query = (values: Record<string, string>) =>
	new URLSearchParams(values).toString();

export const getRecipeShareMessage = (title: string, url: string) =>
	`${title} on ${APP_NAME}: ${url}`;

/**
 * Prefilled share links for a public recipe link. Each destination receives only the
 * recipe name and its link, and nothing is sent until the person picks a destination
 * and confirms there.
 */
export const getRecipeShareDestinations = ({
	url,
	title,
	includeMessenger,
}: RecipeShareDestinationInput): RecipeShareDestination[] => {
	const message = getRecipeShareMessage(title, url);
	const destinations: (RecipeShareDestination | null)[] = [
		{
			id: "text",
			label: "Text message",
			// `?&body=` fills the message on both iOS and Android.
			href: `sms:?&body=${encodeURIComponent(message)}`,
			opensInNewTab: false,
		},
		{
			id: "email",
			label: "Email",
			// Mail apps read `+` literally, so spaces are percent-encoded.
			href: `mailto:?${query({ subject: `${title} on ${APP_NAME}`, body: message }).replaceAll("+", "%20")}`,
			opensInNewTab: false,
		},
		{
			id: "whatsapp",
			label: "WhatsApp",
			href: `https://wa.me/?${query({ text: message })}`,
			opensInNewTab: true,
		},
		{
			id: "facebook",
			label: "Facebook",
			href: `https://www.facebook.com/sharer/sharer.php?${query({ u: url })}`,
			opensInNewTab: true,
		},
		includeMessenger
			? {
					id: "messenger",
					label: "Messenger",
					href: `fb-messenger://share/?${query({ link: url })}`,
					opensInNewTab: false,
				}
			: null,
		{
			id: "x",
			label: "X",
			href: `https://x.com/intent/post?${query({ text: `${title} on ${APP_NAME}`, url })}`,
			opensInNewTab: true,
		},
		{
			id: "threads",
			label: "Threads",
			href: `https://www.threads.net/intent/post?${query({ text: message })}`,
			opensInNewTab: true,
		},
		{
			id: "bluesky",
			label: "Bluesky",
			href: `https://bsky.app/intent/compose?${query({ text: message })}`,
			opensInNewTab: true,
		},
		{
			id: "reddit",
			label: "Reddit",
			href: `https://www.reddit.com/submit?${query({ url, title })}`,
			opensInNewTab: true,
		},
		{
			id: "pinterest",
			label: "Pinterest",
			href: `https://www.pinterest.com/pin/create/button/?${query({ url, description: title })}`,
			opensInNewTab: true,
		},
		{
			id: "linkedin",
			label: "LinkedIn",
			href: `https://www.linkedin.com/sharing/share-offsite/?${query({ url })}`,
			opensInNewTab: true,
		},
		{
			id: "telegram",
			label: "Telegram",
			href: `https://t.me/share/url?${query({ url, text: title })}`,
			opensInNewTab: true,
		},
	];
	return destinations.filter(
		(destination): destination is RecipeShareDestination =>
			destination !== null,
	);
};
