import type {
	ImageLike,
	OutputFormats,
	RecognizeOptions,
	RecognizeResult,
	Worker,
	WorkerOptions,
} from "tesseract.js";
// The reader's files are bundled and served by BlendCalc, never by a public CDN.
import readerWorkerUrl from "tesseract.js/dist/worker.min.js?url";
import baselineEngineUrl from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import simdEngineUrl from "tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url";
import englishLanguageDataUrl from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";

export const OCR_WORKER_IDLE_TIMEOUT_MILLISECONDS = 5_000;

// The WebAssembly SIMD check from wasm-feature-detect 1.8.0, which Tesseract.js uses to
// choose the same engine when it loads its files from a CDN.
const WEBASSEMBLY_SIMD_PROBE = new Uint8Array([
	0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8,
	0, 65, 0, 253, 15, 253, 98, 11,
]);

const supportsWebAssemblySimd = () => {
	try {
		return WebAssembly.validate(WEBASSEMBLY_SIMD_PROBE);
	} catch {
		return false;
	}
};

// The worker resolves relative paths against its own script, so hand it full URLs.
const toAbsoluteUrl = (url: string) => new URL(url, import.meta.url).href;

/**
 * Points Tesseract.js at the bundled worker, engine and English data. Tesseract
 * fetches `${langPath}/eng.traineddata.gz`; ending the path in `?` turns that suffix
 * into an ignored query, so the hashed asset is fetched as built.
 */
const createOcrWorkerAssetOptions = (): Partial<WorkerOptions> => ({
	workerPath: toAbsoluteUrl(readerWorkerUrl),
	workerBlobURL: false,
	corePath: toAbsoluteUrl(
		supportsWebAssemblySimd() ? simdEngineUrl : baselineEngineUrl,
	),
	langPath: `${toAbsoluteUrl(englishLanguageDataUrl)}?`,
	gzip: true,
	cacheMethod: "none",
});

type OcrWorkerProgress = { status: string; progress: number };

export class OcrWorkerCoordinatorError extends Error {
	constructor(
		readonly phase: "worker-load" | "worker-configure" | "recognition",
		options?: ErrorOptions,
	) {
		super(`OCR ${phase} failed`, options);
		this.name = "OcrWorkerCoordinatorError";
	}
}

type CoordinatedRecognitionOptions = {
	image: ImageLike;
	parameters: Record<string, string>;
	recognizeOptions?: Partial<RecognizeOptions>;
	output?: Partial<OutputFormats>;
	onProgress?: (progress: OcrWorkerProgress) => void;
	signal?: AbortSignal;
	timeoutMilliseconds: number;
};

let worker: Worker | null = null;
let workerPromise: Promise<Worker> | null = null;
let queue: Promise<void> = Promise.resolve();
let activeProgress: ((progress: OcrWorkerProgress) => void) | undefined;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

const abortError = (message: string, signal?: AbortSignal) =>
	signal?.reason ?? new DOMException(message, "AbortError");

const clearIdleTimer = () => {
	if (!idleTimer) return;
	clearTimeout(idleTimer);
	idleTimer = null;
};

const terminateWorker = async () => {
	clearIdleTimer();
	const currentWorker = worker;
	const pendingWorker = workerPromise;
	worker = null;
	workerPromise = null;
	activeProgress = undefined;
	if (currentWorker) {
		await currentWorker.terminate().catch(() => undefined);
		return;
	}
	if (pendingWorker) {
		const createdWorker = await pendingWorker.catch(() => null);
		await createdWorker?.terminate().catch(() => undefined);
	}
};

const scheduleIdleTermination = () => {
	clearIdleTimer();
	idleTimer = setTimeout(() => {
		void terminateWorker();
	}, OCR_WORKER_IDLE_TIMEOUT_MILLISECONDS);
};

const getWorker = async () => {
	clearIdleTimer();
	if (worker) return worker;
	if (!workerPromise) {
		workerPromise = import("tesseract.js")
			.then(({ createWorker }) =>
				createWorker("eng", 1, {
					...createOcrWorkerAssetOptions(),
					errorHandler: () => undefined,
					logger: (message) => {
						activeProgress?.({
							status: message.status,
							progress: Math.max(0, Math.min(1, message.progress ?? 0)),
						});
					},
				}),
			)
			.then((createdWorker) => {
				worker = createdWorker;
				return createdWorker;
			})
			.catch((error) => {
				throw new OcrWorkerCoordinatorError("worker-load", { cause: error });
			});
	}
	return workerPromise;
};

const raceRecognition = async (
	promise: Promise<RecognizeResult>,
	{
		signal,
		timeoutMilliseconds,
	}: Pick<CoordinatedRecognitionOptions, "signal" | "timeoutMilliseconds">,
) => {
	if (signal?.aborted) throw abortError("Recognition cancelled", signal);
	let timeout: ReturnType<typeof setTimeout> | null = null;
	let abort: (() => void) | null = null;
	try {
		return await Promise.race([
			promise,
			new Promise<never>((_, reject) => {
				timeout = setTimeout(() => {
					reject(new DOMException("Recognition timed out", "TimeoutError"));
				}, timeoutMilliseconds);
				if (signal) {
					abort = () => reject(abortError("Recognition cancelled", signal));
					signal.addEventListener("abort", abort, { once: true });
				}
			}),
		]);
	} finally {
		if (timeout) clearTimeout(timeout);
		if (signal && abort) signal.removeEventListener("abort", abort);
	}
};

const executeRecognition = async (
	options: CoordinatedRecognitionOptions,
): Promise<RecognizeResult> => {
	if (options.signal?.aborted)
		throw abortError("Recognition cancelled", options.signal);
	let completed = false;
	try {
		const activeWorker = await getWorker();
		if (options.signal?.aborted)
			throw abortError("Recognition cancelled", options.signal);
		activeProgress = options.onProgress;
		try {
			await activeWorker.setParameters(options.parameters);
		} catch (error) {
			throw new OcrWorkerCoordinatorError("worker-configure", {
				cause: error,
			});
		}
		let result: RecognizeResult;
		try {
			const recognition = activeWorker.recognize(
				options.image,
				options.recognizeOptions,
				options.output,
			);
			result = await raceRecognition(recognition, options);
		} catch (error) {
			if (error instanceof DOMException) throw error;
			throw new OcrWorkerCoordinatorError("recognition", { cause: error });
		}
		completed = true;
		return result;
	} finally {
		activeProgress = undefined;
		if (completed) scheduleIdleTermination();
		else await terminateWorker();
	}
};

export const runCoordinatedOcrRecognition = (
	options: CoordinatedRecognitionOptions,
): Promise<RecognizeResult> => {
	const result = queue.then(
		() => executeRecognition(options),
		() => executeRecognition(options),
	);
	queue = result.then(
		() => undefined,
		() => undefined,
	);
	return result;
};

export const disposeOcrWorkerCoordinator = async () => {
	await queue;
	await terminateWorker();
};
