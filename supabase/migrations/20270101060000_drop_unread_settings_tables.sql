-- Three settings tables held copies of values that application code owns.
--
-- blendCalcAPI scopes and the scope each operation requires live in
-- src/lib/blendCalcAPI/blendCalcAPIScopes.ts, which is what key checks enforce.
-- blendcalc_api_scopes and blendcalc_api_scope_policies held a copy of the same six
-- scopes and six operations that no function, view, route or script read.
--
-- mix_runtime_configuration held the Mix point-goal tolerance and default serving
-- amount, which the app now keeps as constants, plus chart thresholds nothing used.
-- The application release that stopped reading it shipped before this migration.

-- The inert export role owns the export views. Assume it only to drop the three views,
-- with the same temporary membership boundary as the export migrations. Dropping the
-- tables then removes their export-owner policies and column grants.
grant rehearsal_export_owner to postgres with inherit false, set true;
set local role rehearsal_export_owner;

drop view rehearsal_export."blendcalc_api_scope_policies_v1";
drop view rehearsal_export."blendcalc_api_scopes_v1";
drop view rehearsal_export."mix_runtime_configuration_v1";

reset role;
revoke rehearsal_export_owner from postgres;

-- Operation policies reference scopes, so they go first.
drop table public.blendcalc_api_scope_policies;
drop table public.blendcalc_api_scopes;
drop table public.mix_runtime_configuration;
