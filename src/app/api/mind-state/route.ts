import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getOrRefreshMindState,
  runSubconsciousSynthesis,
  type MindState
} from '@/lib/subconscious-engine';

function normalizeMindStateResponse(state: MindState): MindState {
  return {
    vectors: state.vectors,
    tensions: Array.isArray(state.tensions) ? state.tensions : [],
    prediction_errors: Array.isArray(state.prediction_errors) ? state.prediction_errors : [],
    pattern_alerts: Array.isArray(state.pattern_alerts) ? state.pattern_alerts : [],
    reconsolidation_diffs: Array.isArray(state.reconsolidation_diffs) ? state.reconsolidation_diffs : [],
    lastSynthesized: state.lastSynthesized || new Date().toISOString()
  };
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const refresh = searchParams.get('refresh') === 'true';

    const mindState = await getOrRefreshMindState(supabase, user.id, refresh);
    return NextResponse.json(normalizeMindStateResponse(mindState));
  } catch (error: any) {
    console.error('Mind state error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const freshState = await runSubconsciousSynthesis(supabase, user.id);
    return NextResponse.json(normalizeMindStateResponse(freshState));
  } catch (error: any) {
    console.error('Force synthesis error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
