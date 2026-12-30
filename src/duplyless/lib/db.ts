import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Database as GlobalDatabase } from '@/integrations/supabase/types';
import type { Database } from '../types';
export const dpl = (client: SupabaseClient<GlobalDatabase> = supabase): SupabaseClient<Database> => client as unknown as SupabaseClient<Database>;
export const DPL_SCREENSHOTS = 'dpl-screenshots';
export const DPL_MEDIA = 'dpl-media';
