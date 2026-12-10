/**
 * Decision & "What-If" Scenario Simulator Engine
 * Simulates high-stakes life, career, financial, and personal decisions
 * strictly grounded against the user's real knowledge graph constraints.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { chatJSON } from './llm';
import { compileAlivePersonaContext } from './alive-intelligence';
import { executeHybridGraphRAG, type HybridGraphResult } from './graphrag';
import { z } from 'zod';

export interface DecisionSimulationResult {
  scenario: string;
  verdict: string;
  success_probability: number; // 0-100%
  financial_impact: string;
  career_trajectory: string;
  wellbeing_and_psychology: string;
  tactical_steps: string[];
  blindspots: string[];
  alter_ego_quote: string;
  timestamp: string;
}

const simulationSchema = z.object({
  verdict: z.string().describe("Clear, definitive decision verdict: 'RECOMMENDED GREEN LIGHT', 'CONDITIONAL GO', or 'HIGH RISK CAUTION' with core rationale"),
  success_probability: z.number().min(0).max(100).describe("Realistic percentage chance of achieving desired outcome based on real historical consistency"),
  financial_impact: z.string().describe("Detailed breakdown of cash flow, debt clearance, and savings impact"),
  career_trajectory: z.string().describe("Impact on reaching career targets, modern tech stack vs legacy code, and mobility"),
  wellbeing_and_psychology: z.string().describe("Impact on mental stress, consistency, habits, and family/social life"),
  tactical_steps: z.array(z.string()).describe("3-5 concrete tactical moves to execute this scenario safely"),
  blindspots: z.array(z.string()).describe("2-3 uncomfortable truths or hidden risks the user is glossing over"),
  alter_ego_quote: z.string().describe("A poignant, witty, unfiltered quote from their own inner consciousness evaluating the choice")
});

function buildDeterministicSimulation(
  scenario: string,
  persona: NonNullable<Awaited<ReturnType<typeof compileAlivePersonaContext>>>,
  ragResult: HybridGraphResult | null
): DecisionSimulationResult {
  const mindState = persona.me?.props?.mind_state;
  const vectors = mindState?.vectors;

  const relevantSeeds = (ragResult?.seeds || []).slice(0, 4).map((s: any) => s.name);
  const financeFacts = persona.facts.filter((f: any) =>
    /sip|debt|salary|budget|invest|finance|saving|cost|loan|runway/i.test(`${f.key} ${f.value}`)
  );
  const careerFacts = persona.facts.filter((f: any) =>
    /stack|career|role|relocation|work|focus|typescript|next|japan|country/i.test(`${f.key} ${f.value}`)
  );
  const healthFacts = persona.facts.filter((f: any) =>
    /gym|workout|sleep|deadlift|fitness|health|diet/i.test(`${f.key} ${f.value}`)
  );

  const avgVector = vectors
    ? Math.round(
        (vectors.career_score +
          vectors.finance_score +
          vectors.fitness_score +
          vectors.execution_score +
          vectors.mindset_score) /
          5
      )
    : 65;

  const isHighRisk = /quit|all-in|borrow|loan|drop everything|without savings/i.test(scenario);
  const successProb = Math.max(
    32,
    Math.min(86, isHighRisk ? avgVector - 18 : avgVector)
  );
  const verdict =
    successProb >= 72
      ? 'RECOMMENDED GREEN LIGHT — Aligned with active graph pillars'
      : successProb >= 55
        ? 'CONDITIONAL GO — Executable with explicit guardrails'
        : 'HIGH RISK CAUTION — Requires stronger buffer before committing';

  const anchorLabel =
    relevantSeeds.length > 0
      ? relevantSeeds.join(', ')
      : persona.placesAndTastes.slice(0, 3).map((p: any) => p.name).join(', ') || 'your recorded core habits';

  const financialImpact =
    financeFacts.length > 0
      ? `Grounded against your financial facts (${financeFacts.slice(0, 3).map((f: any) => `${f.key}: ${f.value}`).join('; ')}), ${
          vectors ? `your Finance vector sits at ${vectors.finance_score}%. ` : ''
        }Protect liquid runway before increasing fixed commitments.`
      : `Current Finance vector is ${vectors?.finance_score ?? 60}%. Quantify upfront cash outlay and 6-month runway impact before executing "${scenario.slice(0, 60)}".`;

  const careerTrajectory =
    careerFacts.length > 0
      ? `Connects directly with ${careerFacts.slice(0, 3).map((f: any) => `${f.key}: ${f.value}`).join('; ')}. ${
          relevantSeeds.length > 0 ? `GraphRAG surfaced related nodes (${relevantSeeds.join(', ')}).` : ''
        }`
      : `Career vector (${vectors?.career_score ?? 65}%) favors moves that compound your core engineering and creative leverage.`;

  const wellbeingAndPsychology =
    healthFacts.length > 0
      ? `Mindset (${vectors?.mindset_score ?? 68}%) and Fitness (${vectors?.fitness_score ?? 60}%) depend on protecting routines (${healthFacts.slice(0, 2).map((f: any) => f.value).join(', ')}) alongside ${persona.socialCircle.slice(0, 2).map((p: any) => p.name).join(' & ') || 'your close circle'}.`
      : `Execution vector (${vectors?.execution_score ?? 64}%) shows progress sticks best when anchored to existing daily blocks rather than sudden overhauls.`;

  const tacticalSteps = [
    `Stress-test "${scenario.slice(0, 70)}" in a 14-day low-cost pilot before making irreversible commitments.`,
    relevantSeeds.length > 0
      ? `Leverage existing connected nodes (${relevantSeeds.slice(0, 3).join(', ')}) to shorten ramp-up time.`
      : `Map the concrete dependencies inside your graph before starting week 1.`,
    persona.socialCircle.length > 0
      ? `Run a 20-minute reality check with ${persona.socialCircle[0].name} to uncover blindspots early.`
      : `Schedule a mid-point review in 7 days to measure real energy vs. expected output.`
  ];

  const firstTension = mindState?.tensions?.[0];
  const blindspots = [
    firstTension
      ? `Active cognitive tension — ${firstTension.headline}: ${firstTension.actionable_directive}`
      : `Over-optimism on daily bandwidth when existing routines already compete for morning hours.`,
    `External LLM synthesis is offline, so this simulation is grounded deterministically on ${anchorLabel}.`
  ];

  const alterEgoQuote = vectors?.daily_thought
    ? `Knowing myself: "${vectors.daily_thought}" — so only commit if I can protect the boring daily reps.`
    : `Don't confuse a clean plan with completed reps. Run the smallest real test this week.`;

  return {
    scenario,
    verdict,
    success_probability: successProb,
    financial_impact: financialImpact,
    career_trajectory: careerTrajectory,
    wellbeing_and_psychology: wellbeingAndPsychology,
    tactical_steps: tacticalSteps,
    blindspots,
    alter_ego_quote: alterEgoQuote,
    timestamp: new Date().toISOString()
  };
}

/**
 * Executes a deep multi-factor decision simulation.
 */
export async function simulateScenario(
  scenario: string,
  supabase: SupabaseClient,
  userId?: string
): Promise<DecisionSimulationResult> {
  const [persona, ragResult] = await Promise.all([
    compileAlivePersonaContext(supabase, userId),
    executeHybridGraphRAG(scenario, supabase, 6).catch(() => null)
  ]);

  if (!persona) {
    throw new Error('User context not available for simulation');
  }

  const systemPrompt = `You are the High-Stakes Decision Simulator of ${persona.me.name || 'the user'}'s Virtual Brain.
Your role is to run a rigorous, brutally honest, multi-domain simulation of a scenario ${persona.me.name || 'the user'} is contemplating.

GROUNDING FACTS (DO NOT INVENT DIFFERENT REALITIES):
- Identity: ${persona.me.name || 'The User'}. ${persona.me.summary || ''}
- Core Facts: ${persona.facts.length ? persona.facts.map((f: any) => f.key + ': ' + f.value).join('; ') : 'No specific facts known.'}
- Social Context: ${persona.socialCircle.length ? persona.socialCircle.map((p: any) => p.name).join(', ') : 'Unknown.'}
- Lifestyle & Preferences: ${persona.placesAndTastes.length ? persona.placesAndTastes.map((p: any) => p.name).join(', ') : 'Unknown.'}
- Recent Memories: ${persona.sampleMemories.length ? persona.sampleMemories.map((m: any) => m.text).join(' | ') : 'No recent memories.'}
- Baseline: If specific facts (like salary, weight, or habits) are missing, gracefully evaluate based on whatever information is available with sensible defaults for a professional adult.

INSTRUCTIONS:
1. Pressure-test the scenario against their ACTUAL numbers and psychological tendencies extracted from the facts.
2. Be brutally realistic about execution: If a plan assumes massive sudden behavior changes, call it out based on past track record.
3. Calculate an honest success probability (0-100%).
4. Deliver an unfiltered Alter-Ego Verdict that feels like their highest-clarity self speaking back to them.`;

  const prompt = `SCENARIO TO SIMULATE:
"${scenario}"

Run the full decision simulation.`;

  try {
    const sim = await chatJSON({
      system: systemPrompt,
      prompt,
      schema: simulationSchema,
      temperature: 0.3
    });

    return {
      scenario,
      verdict: sim.verdict,
      success_probability: sim.success_probability,
      financial_impact: sim.financial_impact,
      career_trajectory: sim.career_trajectory,
      wellbeing_and_psychology: sim.wellbeing_and_psychology,
      tactical_steps: sim.tactical_steps,
      blindspots: sim.blindspots,
      alter_ego_quote: sim.alter_ego_quote,
      timestamp: new Date().toISOString()
    };
  } catch (llmErr: any) {
    console.warn('[decision-simulator] LLM unavailable, returning deterministic GraphRAG simulation:', llmErr?.message || llmErr);
    return buildDeterministicSimulation(scenario, persona, ragResult);
  }
}
