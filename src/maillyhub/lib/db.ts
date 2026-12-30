import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database as Global } from '@/integrations/supabase/types';
import { supabase } from '@/integrations/supabase/client';
import type { MaillyDatabase } from '../types';
export const mlh = (client: SupabaseClient<Global> = supabase):SupabaseClient<MaillyDatabase> => client as unknown as SupabaseClient<MaillyDatabase>;
