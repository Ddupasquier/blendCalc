import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createLocalQaServiceRoleDatabaseClient } from "./localQaDatabase";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);
const CONFIRMATION_WAIT_MS = 15_000;

type MailpitAddress = { Address?: string };
type MailpitMessage = {
	ID?: string;
	To?: MailpitAddress[];
	HTML?: string;
};

const assertLocalOrigin = (value: string, port: string) => {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error("Registration fixtures require a valid local TEST origin.");
	}
	if (
		url.protocol !== "http:" ||
		!LOOPBACK_HOSTS.has(url.hostname) ||
		url.port !== port ||
		url.username ||
		url.password ||
		url.search ||
		url.hash
	)
		throw new Error(
			"Registration fixtures require the maintained loopback TEST ports.",
		);
	return url.origin;
};

/**
 * Own one actual UI-created account and its captured local confirmation mail.
 * Mailpit REST shape: https://mailpit.axllent.org/docs/api-v1/
 * No account generation, confirmation bypass, mailbox clearing or external delivery.
 */
export const createLocalQaRegistration = async (applicationBaseUrl: string) => {
	const appOrigin = assertLocalOrigin(applicationBaseUrl, "5174");
	const environment = parseEnv(await readFile(".env.test.local", "utf8"));
	const authOrigin = assertLocalOrigin(
		environment.PUBLIC_SUPABASE_URL ?? "",
		"54321",
	);
	if (
		environment.PUBLIC_SITE_URL &&
		assertLocalOrigin(environment.PUBLIC_SITE_URL, "5174") !== appOrigin
	)
		throw new Error(
			"The registration fixture does not match the TEST app origin.",
		);
	const admin = await createLocalQaServiceRoleDatabaseClient();
	const mailpit = new URL(authOrigin);
	mailpit.port = "54324";
	const email = `qa-guest-register-${randomUUID()}@blendcalc.local`;
	const password =
		process.env.PLAYWRIGHT_QA_PASSWORD ?? "BlendCalc-Local-QA-2026!";
	const messageIds = new Set<string>();
	let createdUserId: string | null = null;
	const confirmationDiagnostics: {
		searchPolls: number;
		maximumSummaries: number;
		maximumOwnedSummaries: number;
		messageReads: number;
		hrefsInspected: number;
		linkParseFailed: boolean;
		rejectedChecks: Record<string, true>;
	} = {
		searchPolls: 0,
		maximumSummaries: 0,
		maximumOwnedSummaries: 0,
		messageReads: 0,
		hrefsInspected: 0,
		linkParseFailed: false,
		rejectedChecks: {},
	};

	const isOwnedMessage = (message: MailpitMessage) =>
		message.To?.length === 1 && message.To[0].Address?.toLowerCase() === email;
	const readOwnedMessages = async () => {
		const url = new URL("/api/v1/search", mailpit);
		url.searchParams.set("query", `to:${email}`);
		url.searchParams.set("limit", "20");
		const response = await fetch(url, {
			signal: AbortSignal.timeout(2_000),
			redirect: "error",
		});
		if (!response.ok)
			throw new Error("Local confirmation mailbox could not be read.");
		const body = (await response.json()) as { messages?: MailpitMessage[] };
		const messages = (body.messages ?? []).filter(isOwnedMessage);
		confirmationDiagnostics.searchPolls += 1;
		confirmationDiagnostics.maximumSummaries = Math.max(
			confirmationDiagnostics.maximumSummaries,
			body.messages?.length ?? 0,
		);
		confirmationDiagnostics.maximumOwnedSummaries = Math.max(
			confirmationDiagnostics.maximumOwnedSummaries,
			messages.length,
		);
		for (const message of messages) {
			if (!message.ID || !/^[a-z\d_-]+$/i.test(message.ID))
				throw new Error("Local confirmation message identity is invalid.");
			messageIds.add(message.ID);
		}
		return messages;
	};
	const readUser = async () => {
		if (createdUserId) {
			const { data, error } = await admin.auth.admin.getUserById(createdUserId);
			if (error || data.user?.email !== email)
				throw new Error(
					"The owned registration account could not be verified.",
				);
			return data.user;
		}
		// Match the maintained local admin helper's page size; never scan indefinitely.
		for (let page = 1; page <= 5; page += 1) {
			const { data, error } = await admin.auth.admin.listUsers({
				page,
				perPage: 1000,
			});
			if (error)
				throw new Error(
					"The local registration account could not be inspected.",
				);
			const user = data.users.find((candidate) => candidate.email === email);
			if (user) {
				createdUserId = user.id;
				return user;
			}
			if (!data.nextPage) return null;
		}
		throw new Error("The bounded local account search was exhausted.");
	};
	const validateConfirmationUrl = (value: string) => {
		try {
			const url = new URL(value.replaceAll("&amp;", "&"));
			const callback = new URL(url.searchParams.get("redirect_to") ?? "");
			const checks = [
				["authOrigin", url.origin === authOrigin],
				["authPath", url.pathname === "/auth/v1/verify"],
				["authUsernameAbsent", !url.username],
				["authPasswordAbsent", !url.password],
				["signupType", url.searchParams.get("type") === "signup"],
				["callbackOrigin", callback.origin === appOrigin],
				["callbackPath", callback.pathname === "/auth/callback"],
				["callbackQueryAbsent", !callback.search],
				["callbackHashAbsent", !callback.hash],
				["callbackUsernameAbsent", !callback.username],
				["callbackPasswordAbsent", !callback.password],
			] as const;
			for (const [name, passed] of checks) {
				if (!passed) confirmationDiagnostics.rejectedChecks[name] = true;
			}
			if (checks.every(([, passed]) => passed)) return url.href;
		} catch {
			confirmationDiagnostics.linkParseFailed = true;
		}
		return null;
	};

	return {
		email,
		password,
		readUser,
		async waitForConfirmationUrl() {
			const deadline = Date.now() + CONFIRMATION_WAIT_MS;
			while (Date.now() < deadline) {
				const messages = await readOwnedMessages();
				for (const summary of messages) {
					if (Date.now() >= deadline) break;
					const response = await fetch(
						new URL(`/api/v1/message/${summary.ID}`, mailpit),
						{
							signal: AbortSignal.timeout(
								Math.max(1, Math.min(2_000, deadline - Date.now())),
							),
							redirect: "error",
						},
					);
					if (!response.ok)
						throw new Error(
							"The owned confirmation message could not be read.",
						);
					const message = (await response.json()) as MailpitMessage;
					confirmationDiagnostics.messageReads += 1;
					if (!isOwnedMessage(message))
						throw new Error("Confirmation recipient ownership did not match.");
					for (const match of (message.HTML ?? "").matchAll(
						/href=["']([^"']+)["']/gi,
					)) {
						confirmationDiagnostics.hrefsInspected += 1;
						const url = validateConfirmationUrl(match[1]);
						if (url) return url;
					}
				}
				await new Promise((resolve) => setTimeout(resolve, 250));
			}
			throw new Error(
				"The local signup confirmation did not arrive within its bounded wait. " +
					JSON.stringify(confirmationDiagnostics),
			);
		},
		async cleanup() {
			const errors: Error[] = [];
			try {
				const user = await readUser();
				if (user) {
					const { error } = await admin.auth.admin.deleteUser(user.id);
					if (error)
						throw new Error(
							"The owned local signup account could not be removed.",
						);
				}
			} catch {
				errors.push(new Error("Local signup account cleanup failed."));
			}
			try {
				await readOwnedMessages();
				if (messageIds.size) {
					const response = await fetch(new URL("/api/v1/messages", mailpit), {
						method: "DELETE",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ IDs: [...messageIds] }),
						signal: AbortSignal.timeout(2_000),
						redirect: "error",
					});
					if (!response.ok)
						throw new Error("Owned confirmation mail could not be removed.");
				}
			} catch {
				errors.push(new Error("Local signup mail cleanup failed."));
			}
			if (errors.length)
				throw new AggregateError(
					errors,
					"Owned local registration cleanup did not finish.",
				);
		},
	};
};
