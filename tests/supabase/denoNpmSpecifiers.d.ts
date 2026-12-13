// Edge Function modules import packages through Deno npm specifiers. Tests that import
// those modules resolve the same package from the application's installed dependencies.
declare module "npm:@supabase/supabase-js@2" {
	export * from "@supabase/supabase-js";
}
