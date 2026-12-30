import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Database as GlobalDatabase } from '@/integrations/supabase/types';
import type { Database } from '../types';
export const sy = (client: SupabaseClient<GlobalDatabase> = supabase): SupabaseClient<Database> => client as unknown as SupabaseClient<Database>;
export const SYGN_BUCKET = 'skysygn-documents';
