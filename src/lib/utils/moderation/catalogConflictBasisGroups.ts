import type { CatalogCorrectionFinding } from "$lib/server/moderation/catalogCorrectionHandoff.server";

/** Fewer conflicts than this read as separate disagreements, not one basis. */
export const MINIMUM_BASIS_GROUP_SIZE = 3;
/** How far one nutrient's ratio may stray from the shared factor. */
const FACTOR_RELATIVE_TOLERANCE = 0.05;
/** A provider value this close to the factor's prediction fits it after label rounding. */
const ROUNDING_TOLERANCE = 0.5;
/** A factor this close to one is a disagreement of size, not a different basis. */
const MINIMUM_FACTOR_DIFFERENCE = 0.1;
/** Sources whose values are not a provider's record of the product. */
const NON_PROVIDER_SOURCE_KEYS = new Set(["unknown", "user-label"]);

export type CatalogConflictBasisGroupMember = {
	findingId: string;
	/** The provider observation that shows the shared factor. */
	observationIndex: number;
	ratio: number;
};

/**
 * Conflicts in which one provider reports every conflicting nutrient of a
 * product at the same multiple of the stored value.
 */
export type CatalogConflictBasisGroup = {
	key: string;
	sourceKey: string;
	sourceName: string;
	factor: number;
	members: CatalogConflictBasisGroupMember[];
};

const median = (values: readonly number[]) => {
	const sorted = [...values].sort((left, right) => left - right);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? sorted[middle]
		: (sorted[middle - 1] + sorted[middle]) / 2;
};

type ProviderObservation = {
	findingId: string;
	observationIndex: number | null;
	stored: number;
	observed: number | null;
};

/**
 * Finds the providers whose values for every conflicting nutrient of this
 * product differ from the stored values by one shared factor. Values that all
 * differ by one factor describe a different amount of food, such as one
 * serving, so they are one basis problem rather than separate disagreements.
 * Pass every current conflict of the product: a factor that holds for some of a
 * provider's conflicts and not others is not a basis problem.
 */
export const findCatalogConflictBasisGroups = (
	findings: readonly CatalogCorrectionFinding[],
): CatalogConflictBasisGroup[] => {
	const bySource = new Map<
		string,
		{ sourceName: string; observations: ProviderObservation[] }
	>();
	for (const finding of findings) {
		const stored = finding.currentValue;
		if (
			finding.type !== "catalog_conflict" ||
			finding.status !== "needs_correction" ||
			!stored?.unit ||
			stored.amountPer100g === null ||
			!(stored.amountPer100g > 0)
		)
			continue;
		const entriesBySource = new Map<string, typeof finding.evidence>();
		for (const evidence of finding.evidence) {
			if (NON_PROVIDER_SOURCE_KEYS.has(evidence.sourceKey)) continue;
			entriesBySource.set(evidence.sourceKey, [
				...(entriesBySource.get(evidence.sourceKey) ?? []),
				evidence,
			]);
		}
		for (const [sourceKey, entries] of entriesBySource) {
			const source = bySource.get(sourceKey) ?? {
				sourceName: entries[0].sourceName,
				observations: [],
			};
			const [entry] = entries;
			// Two observations from one provider leave no single factor to read.
			const comparable =
				entries.length === 1 &&
				entry.unit === stored.unit &&
				entry.amountPer100g !== null &&
				entry.amountPer100g > 0;
			source.observations.push({
				findingId: finding.id,
				observationIndex: comparable ? entry.index : null,
				stored: stored.amountPer100g,
				observed: comparable ? entry.amountPer100g : null,
			});
			bySource.set(sourceKey, source);
		}
	}

	const candidates = [...bySource]
		.flatMap(([sourceKey, { sourceName, observations }]) => {
			if (observations.length < MINIMUM_BASIS_GROUP_SIZE) return [];
			const ratios: number[] = [];
			for (const observation of observations) {
				if (
					observation.observed === null ||
					observation.observationIndex === null
				)
					return [];
				ratios.push(observation.observed / observation.stored);
			}
			const factor = median(ratios);
			if (Math.abs(factor - 1) < MINIMUM_FACTOR_DIFFERENCE) return [];
			const fitsFactor = observations.every(
				(observation, index) =>
					Math.abs(ratios[index] - factor) <=
						factor * FACTOR_RELATIVE_TOLERANCE ||
					Math.abs((observation.observed ?? 0) - factor * observation.stored) <=
						ROUNDING_TOLERANCE,
			);
			if (!fitsFactor) return [];
			return [
				{
					key: `basis-${sourceKey}`,
					sourceKey,
					sourceName,
					factor,
					members: observations.map((observation, index) => ({
						findingId: observation.findingId,
						observationIndex: observation.observationIndex as number,
						ratio: ratios[index],
					})),
				},
			];
		})
		.sort(
			(left, right) =>
				right.members.length - left.members.length ||
				left.sourceKey.localeCompare(right.sourceKey),
		);

	// A conflict takes one decision, so it joins at most one group.
	const grouped = new Set<string>();
	return candidates.filter((group) => {
		if (group.members.some((member) => grouped.has(member.findingId)))
			return false;
		for (const member of group.members) grouped.add(member.findingId);
		return true;
	});
};

/**
 * How many decisions a product's conflicts take once each basis group is
 * decided together. Groups form only when every conflict is loaded.
 */
export const countCatalogConflictDecisions = (
	findings: readonly CatalogCorrectionFinding[],
	totalCount: number,
) => {
	if (findings.length !== totalCount) return totalCount;
	return findCatalogConflictBasisGroups(findings).reduce(
		(count, group) => count - (group.members.length - 1),
		totalCount,
	);
};
