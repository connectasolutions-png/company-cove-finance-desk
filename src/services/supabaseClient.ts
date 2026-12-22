import { supabase } from "@/integrations/supabase/client";
export const supabaseAuthClient = supabase;
export const hasSupabaseConfig = true;
export const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"];
export const supabasePublishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
