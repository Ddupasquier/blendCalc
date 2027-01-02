-- One save function rebuilds a food's nutrition rows.
--
-- Each food table had four copy triggers (nutrients, servings, native
-- measurements, then qualitative statements), and each of their functions
-- worked out its own default source, reference and confidence for every food
-- table. private.save_food_nutrition now works those defaults out in one place
-- and rebuilds the four row families in the same order, and each food table
-- has one trigger that calls it on the same columns as before. Writers can then
-- call the same function directly before the copy triggers are removed.
--
-- Behavior is unchanged. Every family keeps its own defaults; the two row
-- builders that lived inside trigger functions move out with only their
-- variables renamed; no stored row is rewritten. The two existing row builders
-- move from the public schema to private, so the data API no longer lists them.
--
-- The hosted nutrient copy still ran the first draft of 20260615010000, which
-- passed moderator-reviewed instead of imported as the default confidence for
-- an Open Food Facts revision. The saved row is the same either way:
-- normalize_food_nutrient_lineage stores a revision's nutrient row, which has
-- no source observation, with an unknown source and confidence. This function
-- follows the migration file.

alter function public.replace_food_nutrients(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) set schema private;

alter function public.replace_food_servings(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) set schema private;

-- The native-measurement rows, moved out of
-- public.sync_native_food_measurements_from_parent (20260829210000).
create function private.replace_food_nutrient_measurements(
	p_food jsonb,
	p_owner_user_id uuid,
	p_user_food_list_item_id uuid,
	p_custom_food_id uuid,
	p_shared_product_submission_id uuid,
	p_shared_product_id uuid,
	p_shared_product_revision_id uuid,
	p_shared_product_observation_id uuid,
	p_default_source text,
	p_default_source_reference text,
	p_default_confidence text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	delete from public.food_nutrient_measurements measurement
	where (p_user_food_list_item_id is not null and measurement.user_food_list_item_id = p_user_food_list_item_id)
		or (p_custom_food_id is not null and measurement.custom_food_id = p_custom_food_id)
		or (p_shared_product_submission_id is not null and measurement.shared_product_submission_id = p_shared_product_submission_id)
		or (p_shared_product_id is not null and measurement.shared_product_id = p_shared_product_id)
		or (p_shared_product_revision_id is not null and measurement.shared_product_revision_id = p_shared_product_revision_id)
		or (p_shared_product_observation_id is not null and measurement.shared_product_observation_id = p_shared_product_observation_id);

	if jsonb_typeof(p_food -> 'foodNutrients') = 'array' then
		insert into public.food_nutrient_measurements (
			owner_user_id,
			user_food_list_item_id,
			custom_food_id,
			shared_product_submission_id,
			shared_product_id,
			shared_product_revision_id,
			shared_product_observation_id,
			nutrient_id,
			amount,
			unit_name,
			basis_kind,
			basis_quantity,
			basis_unit_key,
			basis_serving_label,
			value_origin,
			value_status,
			value_qualifier,
			source,
			source_reference,
			confidence,
			standard_error,
			source_nutrient_key,
			source_nutrient_code,
			mapping_status,
			mapping_method,
			mapping_review_reference,
			derivation_method
		)
		select distinct on ((nutrient.value ->> 'nutrientId')::bigint)
			p_owner_user_id,
			p_user_food_list_item_id,
			p_custom_food_id,
			p_shared_product_submission_id,
			p_shared_product_id,
			p_shared_product_revision_id,
			p_shared_product_observation_id,
			(nutrient.value ->> 'nutrientId')::bigint,
			(nutrient.value ->> 'value')::numeric,
			coalesce(
				nullif(upper(btrim(nutrient.value ->> 'unitName')), ''),
				upper(definition.default_unit_name)
			),
			coalesce(nullif(btrim(nutrient.value #>> '{measurementBasis,kind}'), ''), 'mass'),
			case
				when jsonb_typeof(nutrient.value #> '{measurementBasis,quantity}') = 'number'
				then (nutrient.value #>> '{measurementBasis,quantity}')::numeric
				else 100
			end,
			coalesce(nullif(btrim(nutrient.value #>> '{measurementBasis,unitKey}'), ''), 'g'),
			case
				when nutrient.value #>> '{measurementBasis,kind}' = 'serving'
				then nullif(btrim(nutrient.value #>> '{measurementBasis,servingLabel}'), '')
				else null
			end,
			coalesce(nullif(btrim(nutrient.value ->> 'valueOrigin'), ''), 'reported'),
			coalesce(nullif(btrim(nutrient.value ->> 'valueStatus'), ''), 'unknown'),
			nullif(btrim(nutrient.value ->> 'valueQualifier'), ''),
			coalesce(nullif(btrim(nutrient.value ->> 'source'), ''), p_default_source),
			coalesce(nullif(btrim(nutrient.value ->> 'sourceReference'), ''), p_default_source_reference),
			coalesce(nullif(btrim(nutrient.value ->> 'confidence'), ''), p_default_confidence),
			case when jsonb_typeof(nutrient.value -> 'standardError') = 'number'
				then (nutrient.value ->> 'standardError')::numeric else null end,
			nullif(btrim(nutrient.value ->> 'sourceNutrientKey'), ''),
			nullif(btrim(nutrient.value ->> 'sourceNutrientCode'), ''),
			coalesce(nullif(btrim(nutrient.value ->> 'mappingStatus'), ''), 'unknown'),
			nullif(btrim(nutrient.value ->> 'mappingMethod'), ''),
			nullif(btrim(nutrient.value ->> 'mappingReviewReference'), ''),
			nullif(btrim(nutrient.value ->> 'derivationMethod'), '')
		from jsonb_array_elements(p_food -> 'foodNutrients') with ordinality nutrient(value, position)
		join public.nutrient_definitions definition
			on definition.nutrient_id = (nutrient.value ->> 'nutrientId')::bigint
		where jsonb_typeof(nutrient.value) = 'object'
			and jsonb_typeof(nutrient.value -> 'nutrientId') = 'number'
			and jsonb_typeof(nutrient.value -> 'value') = 'number'
			and (nutrient.value ->> 'nutrientId')::bigint > 0
			and (nutrient.value ->> 'value')::numeric >= 0
			and coalesce(nullif(btrim(nutrient.value #>> '{measurementBasis,kind}'), ''), 'mass') in ('mass', 'volume', 'serving')
			and case
				when jsonb_typeof(nutrient.value #> '{measurementBasis,quantity}') = 'number'
				then (nutrient.value #>> '{measurementBasis,quantity}')::numeric > 0
				else true
			end
			and (
				coalesce(nullif(btrim(nutrient.value #>> '{measurementBasis,kind}'), ''), 'mass') <> 'serving'
				or nullif(btrim(nutrient.value #>> '{measurementBasis,servingLabel}'), '') is not null
			)
		order by (nutrient.value ->> 'nutrientId')::bigint, nutrient.position;
	end if;

	if jsonb_typeof(p_food -> 'foodServings') = 'array' then
		insert into public.food_servings (
			owner_user_id,
			user_food_list_item_id,
			custom_food_id,
			shared_product_submission_id,
			shared_product_id,
			shared_product_revision_id,
			shared_product_observation_id,
			serving_order,
			label,
			gram_weight,
			milliliter_volume,
			amount,
			unit_key,
			is_primary,
			measure_type,
			is_household_measure,
			source_measure_key,
			origin,
			gram_weight_method,
			calculation_basis,
			source,
			source_reference,
			confidence
		)
		select
			p_owner_user_id,
			p_user_food_list_item_id,
			p_custom_food_id,
			p_shared_product_submission_id,
			p_shared_product_id,
			p_shared_product_revision_id,
			p_shared_product_observation_id,
			serving.position::smallint,
			btrim(serving.value ->> 'label'),
			null,
			case when jsonb_typeof(serving.value -> 'milliliterVolume') = 'number'
				then (serving.value ->> 'milliliterVolume')::numeric else null end,
			case when jsonb_typeof(serving.value -> 'amount') = 'number'
				then (serving.value ->> 'amount')::numeric else null end,
			nullif(btrim(serving.value ->> 'unitKey'), ''),
			case when jsonb_typeof(serving.value -> 'isPrimary') = 'boolean'
				then (serving.value ->> 'isPrimary')::boolean else false end,
			nullif(btrim(serving.value ->> 'measureType'), ''),
			case when jsonb_typeof(serving.value -> 'isHouseholdMeasure') = 'boolean'
				then (serving.value ->> 'isHouseholdMeasure')::boolean else false end,
			nullif(btrim(serving.value ->> 'sourceMeasureKey'), ''),
			coalesce(nullif(btrim(serving.value ->> 'origin'), ''), 'unknown'),
			coalesce(nullif(btrim(serving.value ->> 'gramWeightMethod'), ''), 'unknown'),
			nullif(btrim(serving.value ->> 'calculationBasis'), ''),
			coalesce(nullif(btrim(serving.value ->> 'source'), ''), p_default_source),
			coalesce(nullif(btrim(serving.value ->> 'sourceReference'), ''), p_default_source_reference),
			coalesce(nullif(btrim(serving.value ->> 'confidence'), ''), p_default_confidence)
		from jsonb_array_elements(p_food -> 'foodServings') with ordinality serving(value, position)
		where jsonb_typeof(serving.value) = 'object'
			and jsonb_typeof(serving.value -> 'gramWeight') <> 'number'
			and nullif(btrim(serving.value ->> 'label'), '') is not null
			and (
				(jsonb_typeof(serving.value -> 'milliliterVolume') = 'number' and (serving.value ->> 'milliliterVolume')::numeric > 0)
				or (
					jsonb_typeof(serving.value -> 'amount') = 'number'
					and (serving.value ->> 'amount')::numeric > 0
					and exists (
						select 1 from public.serving_measure_units unit
						where unit.key = serving.value ->> 'unitKey' and unit.enabled
					)
				)
			)
		on conflict do nothing;
	end if;

	delete from public.food_nutrients nutrient
	where nutrient.derivation_method = 'exact-native-basis-to-100g'
		and (
			(p_user_food_list_item_id is not null and nutrient.user_food_list_item_id = p_user_food_list_item_id)
			or (p_custom_food_id is not null and nutrient.custom_food_id = p_custom_food_id)
			or (p_shared_product_submission_id is not null and nutrient.shared_product_submission_id = p_shared_product_submission_id)
			or (p_shared_product_id is not null and nutrient.shared_product_id = p_shared_product_id)
			or (p_shared_product_revision_id is not null and nutrient.shared_product_revision_id = p_shared_product_revision_id)
			or (p_shared_product_observation_id is not null and nutrient.shared_product_observation_id = p_shared_product_observation_id)
		);

	with current_measurements as (
		select measurement.*
		from public.food_nutrient_measurements measurement
		where (p_user_food_list_item_id is not null and measurement.user_food_list_item_id = p_user_food_list_item_id)
			or (p_custom_food_id is not null and measurement.custom_food_id = p_custom_food_id)
			or (p_shared_product_submission_id is not null and measurement.shared_product_submission_id = p_shared_product_submission_id)
			or (p_shared_product_id is not null and measurement.shared_product_id = p_shared_product_id)
			or (p_shared_product_revision_id is not null and measurement.shared_product_revision_id = p_shared_product_revision_id)
			or (p_shared_product_observation_id is not null and measurement.shared_product_observation_id = p_shared_product_observation_id)
	), exact_mass_bases as (
		select
			measurement.*,
			case
				when measurement.basis_kind = 'mass' and basis_unit.dimension = 'weight'
					then measurement.basis_quantity * basis_unit.conversion_to_base
				when measurement.basis_kind = 'volume'
					and basis_unit.dimension = 'volume'
					and exact_serving.gram_weight is not null
					and exact_serving.milliliter_volume is not null
					then measurement.basis_quantity * basis_unit.conversion_to_base
						* exact_serving.gram_weight / exact_serving.milliliter_volume
				when measurement.basis_kind = 'serving'
					and exact_serving.gram_weight is not null
					then measurement.basis_quantity * exact_serving.gram_weight
				else null
			end as exact_basis_grams
		from current_measurements measurement
		left join public.serving_measure_units basis_unit
			on basis_unit.key = measurement.basis_unit_key
			and basis_unit.enabled
		left join lateral (
			select serving.gram_weight, serving.milliliter_volume
			from public.food_servings serving
			where ((p_user_food_list_item_id is not null and serving.user_food_list_item_id = p_user_food_list_item_id)
				or (p_custom_food_id is not null and serving.custom_food_id = p_custom_food_id)
				or (p_shared_product_submission_id is not null and serving.shared_product_submission_id = p_shared_product_submission_id)
				or (p_shared_product_id is not null and serving.shared_product_id = p_shared_product_id)
				or (p_shared_product_revision_id is not null and serving.shared_product_revision_id = p_shared_product_revision_id)
				or (p_shared_product_observation_id is not null and serving.shared_product_observation_id = p_shared_product_observation_id))
				and serving.gram_weight is not null
				and serving.gram_weight_method <> 'unknown'
				and (
					(measurement.basis_kind = 'volume' and serving.milliliter_volume is not null)
					or (
						measurement.basis_kind = 'serving'
						and btrim(regexp_replace(
							lower(serving.label),
							'[[:space:]]*[(][[:space:]]*[0-9]+([.][0-9]+)?[[:space:]]*(g|gram|grams)[[:space:]]*[)][[:space:]]*$',
							'',
							'i'
						)) = btrim(regexp_replace(
							lower(measurement.basis_serving_label),
							'[[:space:]]*[(][[:space:]]*[0-9]+([.][0-9]+)?[[:space:]]*(g|gram|grams)[[:space:]]*[)][[:space:]]*$',
							'',
							'i'
						))
					)
				)
			order by serving.is_primary desc, serving.serving_order
			limit 1
		) exact_serving on measurement.basis_kind in ('volume', 'serving')
	)
	insert into public.food_nutrients (
		owner_user_id,
		user_food_list_item_id,
		custom_food_id,
		shared_product_submission_id,
		shared_product_id,
		shared_product_revision_id,
		shared_product_observation_id,
		nutrient_id,
		amount_per_100g,
		unit_name,
		value_origin,
		value_status,
		value_qualifier,
		source,
		source_reference,
		confidence,
		standard_error,
		source_nutrient_key,
		source_nutrient_code,
		mapping_status,
		mapping_method,
		mapping_review_reference,
		derivation_method
	)
	select
		measurement.owner_user_id,
		measurement.user_food_list_item_id,
		measurement.custom_food_id,
		measurement.shared_product_submission_id,
		measurement.shared_product_id,
		measurement.shared_product_revision_id,
		measurement.shared_product_observation_id,
		measurement.nutrient_id,
		measurement.amount * 100 / measurement.exact_basis_grams,
		measurement.unit_name,
		'derived',
		'derived',
		measurement.value_qualifier,
		measurement.source,
		measurement.source_reference,
		measurement.confidence,
		case when measurement.standard_error is null then null
			else measurement.standard_error * 100 / measurement.exact_basis_grams end,
		measurement.source_nutrient_key,
		measurement.source_nutrient_code,
		measurement.mapping_status,
		measurement.mapping_method,
		measurement.mapping_review_reference,
		'exact-native-basis-to-100g'
	from exact_mass_bases measurement
	where measurement.exact_basis_grams > 0
		and not (
			measurement.basis_kind = 'mass'
			and measurement.basis_quantity = 100
			and measurement.basis_unit_key = 'g'
		)
	on conflict do nothing;
end;
$$;

-- The qualitative statement rows, moved out of
-- public.sync_food_nutrient_qualitative_evidence_from_parent (20260830220000).
create function private.replace_food_nutrient_qualitative_evidence(
	p_food jsonb,
	p_owner_user_id uuid,
	p_user_food_list_item_id uuid,
	p_custom_food_id uuid,
	p_shared_product_submission_id uuid,
	p_shared_product_id uuid,
	p_shared_product_revision_id uuid,
	p_shared_product_observation_id uuid,
	p_default_source text,
	p_default_source_reference text,
	p_default_confidence text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	delete from public.food_nutrient_qualitative_evidence evidence
	where (p_user_food_list_item_id is not null and evidence.user_food_list_item_id = p_user_food_list_item_id)
		or (p_custom_food_id is not null and evidence.custom_food_id = p_custom_food_id)
		or (p_shared_product_submission_id is not null and evidence.shared_product_submission_id = p_shared_product_submission_id)
		or (p_shared_product_id is not null and evidence.shared_product_id = p_shared_product_id)
		or (p_shared_product_revision_id is not null and evidence.shared_product_revision_id = p_shared_product_revision_id)
		or (p_shared_product_observation_id is not null and evidence.shared_product_observation_id = p_shared_product_observation_id);

	if jsonb_typeof(p_food -> 'nutrientQualitativeFacts') = 'array' then
		insert into public.food_nutrient_qualitative_evidence (
			owner_user_id,
			user_food_list_item_id,
			custom_food_id,
			shared_product_submission_id,
			shared_product_id,
			shared_product_revision_id,
			shared_product_observation_id,
			source_observation_id,
			nutrient_id,
			qualitative_status,
			statement_text,
			maximum_amount,
			unit_name,
			basis_kind,
			basis_quantity,
			basis_unit_key,
			basis_serving_label,
			source,
			source_reference,
			confidence,
			source_nutrient_key,
			source_nutrient_code,
			mapping_status,
			mapping_method,
			mapping_review_reference,
			policy_key,
			policy_reference
		)
		select distinct on ((fact.value ->> 'nutrientId')::bigint)
			p_owner_user_id,
			p_user_food_list_item_id,
			p_custom_food_id,
			p_shared_product_submission_id,
			p_shared_product_id,
			p_shared_product_revision_id,
			p_shared_product_observation_id,
			coalesce(
				case when jsonb_typeof(fact.value -> 'sourceObservationId') = 'string'
					then (fact.value ->> 'sourceObservationId')::uuid else null end,
				p_shared_product_observation_id
			),
			(fact.value ->> 'nutrientId')::bigint,
			fact.value ->> 'status',
			btrim(fact.value ->> 'statement'),
			case when jsonb_typeof(fact.value -> 'maximumAmount') = 'number'
				then (fact.value ->> 'maximumAmount')::numeric else null end,
			upper(btrim(fact.value ->> 'unitName')),
			fact.value #>> '{measurementBasis,kind}',
			(fact.value #>> '{measurementBasis,quantity}')::numeric,
			fact.value #>> '{measurementBasis,unitKey}',
			case when fact.value #>> '{measurementBasis,kind}' = 'serving'
				then nullif(btrim(fact.value #>> '{measurementBasis,servingLabel}'), '')
				else null end,
			coalesce(nullif(btrim(fact.value ->> 'source'), ''), p_default_source),
			coalesce(nullif(btrim(fact.value ->> 'sourceReference'), ''), p_default_source_reference),
			coalesce(nullif(btrim(fact.value ->> 'confidence'), ''), p_default_confidence),
			nullif(btrim(fact.value ->> 'sourceNutrientKey'), ''),
			nullif(btrim(fact.value ->> 'sourceNutrientCode'), ''),
			coalesce(nullif(btrim(fact.value ->> 'mappingStatus'), ''), 'unknown'),
			nullif(btrim(fact.value ->> 'mappingMethod'), ''),
			nullif(btrim(fact.value ->> 'mappingReviewReference'), ''),
			nullif(btrim(fact.value ->> 'policyKey'), ''),
			nullif(btrim(fact.value ->> 'policyReference'), '')
		from jsonb_array_elements(p_food -> 'nutrientQualitativeFacts') with ordinality fact(value, position)
		join public.nutrient_definitions definition
			on definition.nutrient_id = (fact.value ->> 'nutrientId')::bigint
		where jsonb_typeof(fact.value) = 'object'
			and jsonb_typeof(fact.value -> 'nutrientId') = 'number'
			and fact.value ->> 'status' in ('below-reporting-threshold', 'present-unquantified')
			and nullif(btrim(fact.value ->> 'statement'), '') is not null
			and nullif(btrim(fact.value ->> 'unitName'), '') is not null
			and fact.value #>> '{measurementBasis,kind}' in ('mass', 'volume', 'serving')
			and jsonb_typeof(fact.value #> '{measurementBasis,quantity}') = 'number'
			and (fact.value #>> '{measurementBasis,quantity}')::numeric > 0
			and nullif(btrim(fact.value #>> '{measurementBasis,unitKey}'), '') is not null
			and (
				fact.value #>> '{measurementBasis,kind}' <> 'serving'
				or nullif(btrim(fact.value #>> '{measurementBasis,servingLabel}'), '') is not null
			)
		order by (fact.value ->> 'nutrientId')::bigint, fact.position;
	end if;
end;
$$;

-- Each family's defaults are the ones its trigger function used, per table.
create function private.save_food_nutrition(
	p_parent_table text,
	p_parent_id uuid,
	p_food jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_owner_user_id uuid;
	v_user_food_list_item_id uuid;
	v_custom_food_id uuid;
	v_shared_product_submission_id uuid;
	v_shared_product_id uuid;
	v_shared_product_revision_id uuid;
	v_shared_product_observation_id uuid;
	v_fdc_id text;
	v_barcode text;
	v_matched_source text;
	v_matched_reference text;
	v_verification_status text;
	v_parent_source text;
	v_parent_source_reference text;
	v_parent_confidence text;
	v_nutrient_source text;
	v_nutrient_source_reference text;
	v_nutrient_confidence text;
	v_serving_source text;
	v_serving_source_reference text;
	v_serving_confidence text;
	v_measurement_source text;
	v_measurement_source_reference text;
	v_measurement_confidence text;
	v_statement_source text;
	v_statement_source_reference text;
	v_statement_confidence text;
begin
	case p_parent_table
		when 'user_food_list_items' then
			select item.id, item.user_id, item.fdc_id::text
			into v_user_food_list_item_id, v_owner_user_id, v_fdc_id
			from public.user_food_list_items item
			where item.id = p_parent_id;
		when 'custom_foods' then
			select custom_food.id, custom_food.user_id, custom_food.fdc_id::text, custom_food.barcode
			into v_custom_food_id, v_owner_user_id, v_fdc_id, v_barcode
			from public.custom_foods custom_food
			where custom_food.id = p_parent_id;
		when 'shared_product_submissions' then
			select
				submission.id,
				submission.submitted_by,
				submission.barcode,
				submission.matched_source,
				submission.matched_reference,
				submission.verification_status
			into
				v_shared_product_submission_id,
				v_owner_user_id,
				v_barcode,
				v_matched_source,
				v_matched_reference,
				v_verification_status
			from public.shared_product_submissions submission
			where submission.id = p_parent_id;
		when 'shared_products' then
			select product.id, product.source, product.source_reference, product.confidence
			into v_shared_product_id, v_parent_source, v_parent_source_reference, v_parent_confidence
			from public.shared_products product
			where product.id = p_parent_id;
		when 'shared_product_revisions' then
			select revision.id, revision.source, revision.source_reference
			into v_shared_product_revision_id, v_parent_source, v_parent_source_reference
			from public.shared_product_revisions revision
			where revision.id = p_parent_id;
		when 'shared_product_observations' then
			select observation.id, observation.source, observation.source_reference
			into v_shared_product_observation_id, v_parent_source, v_parent_source_reference
			from public.shared_product_observations observation
			where observation.id = p_parent_id;
		else
			raise exception 'Unsupported nutrition parent table: %', p_parent_table;
	end case;

	if coalesce(
		v_user_food_list_item_id,
		v_custom_food_id,
		v_shared_product_submission_id,
		v_shared_product_id,
		v_shared_product_revision_id,
		v_shared_product_observation_id
	) is null then
		raise exception 'Nutrition parent % % does not exist', p_parent_table, p_parent_id;
	end if;

	-- Nutrients and servings, as sync_food_nutrients_from_parent
	-- (20260615010000) and sync_food_servings_from_parent (20260717213000) did.
	case p_parent_table
		when 'user_food_list_items' then
			v_nutrient_source := case p_food ->> 'barcodeSource'
				when 'usda' then 'usda'
				when 'open-food-facts' then 'open-food-facts'
				when 'community' then 'community-reviewed'
				when 'manual' then 'user-label'
				else case
					when p_food ? 'sharedProductId' then 'community-reviewed'
					when lower(coalesce(p_food ->> 'dataType', '')) = 'custom' then 'user-label'
					when p_food ? 'fdcId' then 'usda'
					else 'unknown'
				end
			end;
			v_nutrient_source_reference := coalesce(p_food ->> 'barcode', v_fdc_id);
			v_nutrient_confidence := case p_food ->> 'sharedProductConfidence'
				when 'source-verified' then 'source-verified'
				when 'moderator-reviewed' then 'moderator-reviewed'
				when 'corroborated' then 'corroborated'
				else case v_nutrient_source
					when 'usda' then 'source-verified'
					when 'user-label' then 'user-reported'
					when 'community-reviewed' then 'moderator-reviewed'
					else 'imported'
				end
			end;

			v_serving_source := case p_food ->> 'barcodeSource'
				when 'usda' then 'usda'
				when 'open-food-facts' then 'open-food-facts'
				when 'community' then 'community-reviewed'
				when 'manual' then 'user-label'
				else case when p_food ? 'sharedProductId' then 'community-reviewed' else 'usda' end
			end;
			v_serving_source_reference := coalesce(p_food ->> 'barcode', p_food ->> 'gtinUpc', v_fdc_id);
			v_serving_confidence := case v_serving_source
				when 'usda' then 'source-verified'
				when 'community-reviewed' then 'moderator-reviewed'
				when 'user-label' then 'user-reported'
				else 'imported'
			end;

		when 'custom_foods' then
			v_nutrient_source := case p_food ->> 'barcodeSource'
				when 'usda' then 'usda'
				when 'open-food-facts' then 'open-food-facts'
				when 'community' then 'community-reviewed'
				else 'user-label'
			end;
			v_nutrient_source_reference := coalesce(v_barcode, v_fdc_id);
			v_nutrient_confidence := case v_nutrient_source
				when 'usda' then 'source-verified'
				when 'community-reviewed' then 'moderator-reviewed'
				when 'user-label' then 'user-reported'
				else 'imported'
			end;

			v_serving_source := v_nutrient_source;
			v_serving_source_reference := v_nutrient_source_reference;
			v_serving_confidence := v_nutrient_confidence;

		when 'shared_product_submissions' then
			v_nutrient_source := case v_matched_source
				when 'usda' then 'usda'
				when 'open-food-facts' then 'open-food-facts'
				else case p_food ->> 'barcodeSource'
					when 'usda' then 'usda'
					when 'open-food-facts' then 'open-food-facts'
					else 'user-label'
				end
			end;
			v_nutrient_source_reference := coalesce(v_matched_reference, v_barcode);
			v_nutrient_confidence := case v_verification_status
				when 'source_verified' then 'source-verified'
				when 'manual_review' then 'moderator-reviewed'
				else 'user-reported'
			end;

			v_serving_source := coalesce(v_matched_source, 'user-label');
			v_serving_source_reference := v_nutrient_source_reference;
			v_serving_confidence := v_nutrient_confidence;

		when 'shared_products' then
			v_nutrient_source := v_parent_source;
			v_nutrient_source_reference := v_parent_source_reference;
			v_nutrient_confidence := v_parent_confidence;

			v_serving_source := v_nutrient_source;
			v_serving_source_reference := v_nutrient_source_reference;
			v_serving_confidence := v_nutrient_confidence;

		when 'shared_product_revisions' then
			v_nutrient_source := v_parent_source;
			v_nutrient_source_reference := v_parent_source_reference;
			v_nutrient_confidence := case v_parent_source
				when 'usda' then 'source-verified'
				when 'open-food-facts' then 'imported'
				else 'moderator-reviewed'
			end;

			v_serving_source := v_nutrient_source;
			v_serving_source_reference := v_nutrient_source_reference;
			v_serving_confidence := v_nutrient_confidence;

		when 'shared_product_observations' then
			v_nutrient_source := v_parent_source;
			v_nutrient_source_reference := v_parent_source_reference;
			v_nutrient_confidence := case v_parent_source
				when 'usda' then 'source-verified'
				when 'manufacturer' then 'source-verified'
				when 'gs1' then 'source-verified'
				when 'user-label' then 'user-reported'
				else 'imported'
			end;

			v_serving_source := v_nutrient_source;
			v_serving_source_reference := v_nutrient_source_reference;
			v_serving_confidence := v_nutrient_confidence;
	end case;

	-- Native measurements, as sync_native_food_measurements_from_parent
	-- (20260829210000) did: an observation's own source first, otherwise the
	-- food's barcode source, otherwise a personal label or unknown.
	v_measurement_source := coalesce(
		case when p_parent_table = 'shared_product_observations' then v_parent_source end,
		case p_food ->> 'barcodeSource'
			when 'usda' then 'usda'
			when 'open-food-facts' then 'open-food-facts'
			when 'community' then 'community-reviewed'
			when 'manual' then 'user-label'
			else case
				when v_owner_user_id is not null then 'user-label'
				else 'unknown'
			end
		end
	);
	v_measurement_source_reference := coalesce(
		nullif(btrim(p_food ->> 'barcode'), ''),
		nullif(btrim(p_food ->> 'gtinUpc'), '')
	);
	v_measurement_confidence := case
		when v_measurement_source = 'user-label' then 'user-reported'
		when v_measurement_source = 'usda' then 'source-verified'
		else 'imported'
	end;

	-- Qualitative statements, as
	-- sync_food_nutrient_qualitative_evidence_from_parent (20260830220000) did:
	-- the same source, and an observation's own reference first.
	v_statement_source := v_measurement_source;
	v_statement_source_reference := coalesce(
		case when p_parent_table = 'shared_product_observations' then v_parent_source_reference end,
		nullif(btrim(p_food ->> 'barcode'), ''),
		nullif(btrim(p_food ->> 'gtinUpc'), '')
	);
	v_statement_confidence := v_measurement_confidence;

	perform private.replace_food_nutrients(
		p_food,
		v_owner_user_id,
		v_user_food_list_item_id,
		v_custom_food_id,
		v_shared_product_submission_id,
		v_shared_product_id,
		v_shared_product_revision_id,
		v_shared_product_observation_id,
		v_nutrient_source,
		v_nutrient_source_reference,
		v_nutrient_confidence
	);

	perform private.replace_food_servings(
		p_food,
		v_owner_user_id,
		v_user_food_list_item_id,
		v_custom_food_id,
		v_shared_product_submission_id,
		v_shared_product_id,
		v_shared_product_revision_id,
		v_shared_product_observation_id,
		v_serving_source,
		v_serving_source_reference,
		v_serving_confidence
	);

	perform private.replace_food_nutrient_measurements(
		p_food,
		v_owner_user_id,
		v_user_food_list_item_id,
		v_custom_food_id,
		v_shared_product_submission_id,
		v_shared_product_id,
		v_shared_product_revision_id,
		v_shared_product_observation_id,
		v_measurement_source,
		v_measurement_source_reference,
		v_measurement_confidence
	);

	perform private.replace_food_nutrient_qualitative_evidence(
		p_food,
		v_owner_user_id,
		v_user_food_list_item_id,
		v_custom_food_id,
		v_shared_product_submission_id,
		v_shared_product_id,
		v_shared_product_revision_id,
		v_shared_product_observation_id,
		v_statement_source,
		v_statement_source_reference,
		v_statement_confidence
	);
end;
$$;

create function private.sync_food_nutrition_from_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_table_schema <> 'public' then
		raise exception 'Unsupported nutrition parent schema';
	end if;

	if tg_table_name = 'shared_product_observations' then
		perform private.save_food_nutrition(tg_table_name, new.id, new.normalized_food);
	else
		perform private.save_food_nutrition(tg_table_name, new.id, new.food);
	end if;

	return new;
end;
$$;

drop trigger sync_user_food_list_item_nutrients on public.user_food_list_items;
drop trigger sync_user_food_list_item_servings on public.user_food_list_items;
drop trigger zz_sync_user_food_list_item_native_measurements on public.user_food_list_items;
drop trigger zz_sync_user_food_list_item_qualitative_nutrients on public.user_food_list_items;

drop trigger sync_custom_food_nutrients on public.custom_foods;
drop trigger sync_custom_food_servings on public.custom_foods;
drop trigger zz_sync_custom_food_native_measurements on public.custom_foods;
drop trigger zz_sync_custom_food_qualitative_nutrients on public.custom_foods;

drop trigger sync_shared_product_submission_nutrients on public.shared_product_submissions;
drop trigger sync_shared_product_submission_servings on public.shared_product_submissions;
drop trigger zz_sync_shared_product_submission_native_measurements
	on public.shared_product_submissions;
drop trigger zz_sync_shared_product_submission_qualitative_nutrients
	on public.shared_product_submissions;

drop trigger sync_shared_product_nutrients on public.shared_products;
drop trigger sync_shared_product_servings on public.shared_products;
drop trigger zz_sync_shared_product_native_measurements on public.shared_products;
drop trigger zz_sync_shared_product_qualitative_nutrients on public.shared_products;

drop trigger sync_shared_product_revision_nutrients on public.shared_product_revisions;
drop trigger sync_shared_product_revision_servings on public.shared_product_revisions;
drop trigger zz_sync_shared_product_revision_native_measurements
	on public.shared_product_revisions;
drop trigger zz_sync_shared_product_revision_qualitative_nutrients
	on public.shared_product_revisions;

drop trigger sync_shared_product_observation_nutrients on public.shared_product_observations;
drop trigger sync_shared_product_observation_servings on public.shared_product_observations;
drop trigger zz_sync_shared_product_observation_native_measurements
	on public.shared_product_observations;
drop trigger zz_sync_shared_product_observation_qualitative_nutrients
	on public.shared_product_observations;

-- Each trigger takes the nutrient copy's place in its table's alphabetical
-- trigger order, so on shared products it still runs before the trigger that
-- refreshes linked list items.
create trigger sync_user_food_list_item_nutrition
	after insert or update of food on public.user_food_list_items
	for each row execute function private.sync_food_nutrition_from_parent();

create trigger sync_custom_food_nutrition
	after insert or update of food on public.custom_foods
	for each row execute function private.sync_food_nutrition_from_parent();

create trigger sync_shared_product_submission_nutrition
	after insert or update of food, matched_source, matched_reference, verification_status
	on public.shared_product_submissions
	for each row execute function private.sync_food_nutrition_from_parent();

create trigger sync_shared_product_nutrition
	after insert or update of food, source, source_reference, confidence, canonical_provenance
	on public.shared_products
	for each row execute function private.sync_food_nutrition_from_parent();

create trigger sync_shared_product_revision_nutrition
	after insert or update of food, source, source_reference
	on public.shared_product_revisions
	for each row execute function private.sync_food_nutrition_from_parent();

create trigger sync_shared_product_observation_nutrition
	after insert or update of normalized_food, source, source_reference
	on public.shared_product_observations
	for each row execute function private.sync_food_nutrition_from_parent();

drop function public.sync_food_nutrients_from_parent();
drop function public.sync_food_servings_from_parent();
drop function public.sync_native_food_measurements_from_parent();
drop function public.sync_food_nutrient_qualitative_evidence_from_parent();

revoke all on function private.replace_food_nutrient_measurements(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) from public, anon, authenticated;

revoke all on function private.replace_food_nutrient_qualitative_evidence(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) from public, anon, authenticated;

revoke all on function private.save_food_nutrition(text, uuid, jsonb)
	from public, anon, authenticated;

revoke all on function private.sync_food_nutrition_from_parent()
	from public, anon, authenticated;

comment on function private.replace_food_nutrient_measurements(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) is
	'Replaces one food parent''s exact-basis nutrient measurements, adds its servings that have no gram weight, and derives per-100 g rows where an exact mass path exists. Called by private.save_food_nutrition.';

comment on function private.replace_food_nutrient_qualitative_evidence(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) is
	'Replaces one food parent''s qualitative nutrient statements, such as <1 g, from its food JSON. Called by private.save_food_nutrition.';

comment on function private.save_food_nutrition(text, uuid, jsonb) is
	'Rebuilds one food parent''s nutrient, serving, native measurement and qualitative statement rows from the given food JSON, in that order, with each family''s default source, reference and confidence worked out from the parent row.';

comment on function private.sync_food_nutrition_from_parent() is
	'Food table trigger that saves the row''s nutrition through private.save_food_nutrition.';
