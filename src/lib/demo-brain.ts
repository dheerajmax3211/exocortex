import { DOMAIN_HUB_DEFINITIONS, CATEGORY_DEFINITIONS } from './graph-hierarchy';
import { BrainLobeId, mapEntityToBrainLobe } from './graph/neural-atlas';
import type { MindState } from './subconscious-engine';

export interface DemoEntitySpec {
  key: string;
  name: string;
  type:
    | 'person'
    | 'place'
    | 'restaurant'
    | 'dish'
    | 'movie'
    | 'show'
    | 'book'
    | 'school'
    | 'org'
    | 'period'
    | 'event'
    | 'item'
    | 'other';
  aliases?: string[];
  summary: string;
  props: Record<string, any>;
  lobe: BrainLobeId;
  start_date?: string;
}

export interface DemoEdgeSpec {
  srcKey: string; // 'me' or DemoEntitySpec.key
  dstKey: string;
  relation: string;
  occurred_on?: string;
  props?: Record<string, any>;
}

export interface DemoEntrySpec {
  key: string;
  raw_text: string;
  event_date: string;
  source: string;
  entityKeys: string[];
}

export interface DemoFactSpec {
  entityKey: string; // 'me' or DemoEntitySpec.key
  key: string;
  value: string;
  as_of: string;
  valid_from?: string;
  valid_to?: string;
  invalidated_at?: string;
  supersededByValue?: string;
  supersedesPrevious?: boolean;
}

function getHubSpec(name: string, key: string): DemoEntitySpec {
  const def = DOMAIN_HUB_DEFINITIONS.find(d => d.name === name)!;
  return {
    key,
    name: def.name,
    type: 'other',
    aliases: def.aliases,
    summary: def.summary,
    props: { is_domain_hub: true, level: 1, demo_seed: true },
    lobe: mapEntityToBrainLobe({ name: def.name, isDomainHub: true, domainName: def.name })
  };
}

function getCategorySpec(name: string, key: string): DemoEntitySpec {
  const def = CATEGORY_DEFINITIONS.find(c => c.name === name)!;
  return {
    key,
    name: def.name,
    type: 'other',
    aliases: [def.name.toLowerCase()],
    summary: def.summary,
    props: { is_category: true, domain: def.domain, level: 2, demo_seed: true },
    lobe: mapEntityToBrainLobe({ name: def.name, domainName: def.domain })
  };
}

export const DEMO_ENTITIES: DemoEntitySpec[] = [
  // Level 1: All 10 Canonical Domain Hubs (spanning all 6 anatomical lobes)
  getHubSpec('Career & Professional', 'hub_career'),
  getHubSpec('Finance & Wealth', 'hub_finance'),
  getHubSpec('International Relocation', 'hub_relocation'),
  getHubSpec('Mind & Philosophy', 'hub_mind'),
  getHubSpec('Media & Entertainment', 'hub_media'),
  getHubSpec('Travel & Places', 'hub_travel'),
  getHubSpec('Photography', 'hub_photography'),
  getHubSpec('Dating & Relationships', 'hub_dating'),
  getHubSpec('Food Preferences', 'hub_food'),
  getHubSpec('Health & Fitness', 'hub_fitness'),

  // Level 2: 13 Category Nodes
  getCategorySpec('Tech Stack & Skills', 'cat_tech_stack'),
  getCategorySpec('Colleagues & Network', 'cat_colleagues'),
  getCategorySpec('Investments & Assets', 'cat_investments'),
  getCategorySpec('Target Countries', 'cat_target_countries'),
  getCategorySpec('Self-Reflection & Goals', 'cat_reflection'),
  getCategorySpec('Films & Cinema', 'cat_films'),
  getCategorySpec('Television & Series', 'cat_tv'),
  getCategorySpec('Audiobooks & Literature', 'cat_books'),
  getCategorySpec('Destinations & Cities', 'cat_destinations'),
  getCategorySpec('Camera Equipment', 'cat_camera'),
  getCategorySpec('Personal Connections', 'cat_connections'),
  getCategorySpec('Restaurants & Cafes', 'cat_restaurants'),
  getCategorySpec('Strength Training', 'cat_strength'),

  // Level 3: 20 Rich Leaf Entities across all 6 lobes and diverse entity types
  {
    key: 'ent_typescript',
    name: 'TypeScript',
    type: 'other',
    aliases: ['ts', 'typescript'],
    summary: 'Primary systems and web engineering language for full-stack AI tools.',
    props: { domain: 'Career & Professional', rating_10: 9.2, demo_seed: true },
    lobe: 'frontal'
  },
  {
    key: 'ent_nextjs',
    name: 'Next.js',
    type: 'other',
    aliases: ['nextjs', 'next.js'],
    summary: 'Full-stack React framework powering Virtual Brain and side projects.',
    props: { domain: 'Career & Professional', rating_10: 9.0, demo_seed: true },
    lobe: 'frontal'
  },
  {
    key: 'ent_ananya',
    name: 'Ananya Rao',
    type: 'person',
    aliases: ['ananya'],
    summary: 'Staff Systems Architect and architecture sparring partner on distributed ML.',
    props: { domain: 'Career & Professional', role: 'mentor_colleague', demo_seed: true },
    lobe: 'frontal'
  },
  {
    key: 'ent_nifty_sip',
    name: 'Nifty 50 Index SIP',
    type: 'other',
    aliases: ['nifty sip', 'index fund'],
    summary: 'Automated monthly equity index allocation for long-term compounding.',
    props: { domain: 'Finance & Wealth', monthly_inr: 45000, demo_seed: true },
    lobe: 'frontal'
  },
  {
    key: 'ent_japan',
    name: 'Japan',
    type: 'place',
    aliases: ['tokyo', 'japan relocation'],
    summary: 'Top target country for international engineering relocation and craft culture.',
    props: { domain: 'International Relocation', target_quarter: '2026-Q4', demo_seed: true },
    lobe: 'frontal'
  },
  {
    key: 'ent_deep_work',
    name: 'Deep Work Sprint',
    type: 'event',
    aliases: ['deep work', 'morning focus block'],
    summary: 'Daily 90-minute uninterrupted engineering and writing block before noon.',
    props: { domain: 'Mind & Philosophy', cadence: 'weekdays', demo_seed: true },
    lobe: 'frontal'
  },
  {
    key: 'ent_bladerunner',
    name: 'Blade Runner 2049',
    type: 'movie',
    aliases: ['br2049', 'blade runner 2049'],
    summary: 'Denis Villeneuve sci-fi neo-noir with luminous Roger Deakins framing.',
    props: { domain: 'Media & Entertainment', rating_10: 9.5, sentiment: 'good', quote: 'Every frame feels like a painted memory.', demo_seed: true },
    lobe: 'temporal'
  },
  {
    key: 'ent_seven_samurai',
    name: 'Seven Samurai',
    type: 'movie',
    aliases: ['seven samurai', 'kurosawa'],
    summary: 'Akira Kurosawa epic studied for blocking, rain textures, and ensemble pacing.',
    props: { domain: 'Media & Entertainment', rating_10: 9.4, sentiment: 'good', demo_seed: true },
    lobe: 'temporal'
  },
  {
    key: 'ent_severance',
    name: 'Severance',
    type: 'show',
    aliases: ['severance'],
    summary: 'Psychological sci-fi thriller exploring memory partitioning and identity.',
    props: { domain: 'Media & Entertainment', rating_10: 9.1, sentiment: 'good', quote: 'Uncanny mirror to building an externalized memory graph.', demo_seed: true },
    lobe: 'temporal'
  },
  {
    key: 'ent_atomic_habits',
    name: 'Atomic Habits',
    type: 'book',
    aliases: ['atomic habits'],
    summary: 'James Clear playbook on environment design and 1% daily compounding systems.',
    props: { domain: 'Media & Entertainment', rating_10: 8.4, sentiment: 'good', demo_seed: true },
    lobe: 'temporal'
  },
  {
    key: 'ent_kyoto',
    name: 'Kyoto',
    type: 'place',
    aliases: ['kyoto'],
    summary: 'Autumn street photography pilgrimage through Higashiyama and Arashiyama.',
    props: { domain: 'Travel & Places', rating_10: 9.6, sentiment: 'good', demo_seed: true },
    lobe: 'parietal',
    start_date: '2025-11-05'
  },
  {
    key: 'ent_bangalore',
    name: 'Bangalore',
    type: 'place',
    aliases: ['bengaluru', 'bangalore', 'indiranagar'],
    summary: 'Home base in Indiranagar with filter coffee mornings and late-night code.',
    props: { domain: 'Travel & Places', role: 'home_base', demo_seed: true },
    lobe: 'parietal'
  },
  {
    key: 'ent_nikon_z50',
    name: 'Nikon Z50',
    type: 'item',
    aliases: ['z50', 'nikon z50'],
    summary: 'Compact mirrorless APS-C camera body carried on travel and night walks.',
    props: { domain: 'Photography', rating_10: 9.0, sentiment: 'good', demo_seed: true },
    lobe: 'occipital'
  },
  {
    key: 'ent_35mm_lens',
    name: '35mm f/1.8 Prime',
    type: 'item',
    aliases: ['35mm prime', 'nikkor 35mm'],
    summary: 'Fast prime lens chosen for crisp low-light street frames and shallow bokeh.',
    props: { domain: 'Photography', rating_10: 9.3, sentiment: 'good', demo_seed: true },
    lobe: 'occipital'
  },
  {
    key: 'ent_rohan',
    name: 'Rohan Verma',
    type: 'person',
    aliases: ['rohan'],
    summary: 'Close college friend, deadlift training partner, and weekend biryani co-conspirator.',
    props: { domain: 'Dating & Relationships', sentiment: 'good', demo_seed: true },
    lobe: 'limbic'
  },
  {
    key: 'ent_meera',
    name: 'Meera Nair',
    type: 'person',
    aliases: ['meera'],
    summary: 'Thoughtful product designer met over specialty pour-over coffee in Indiranagar.',
    props: { domain: 'Dating & Relationships', sentiment: 'good', demo_seed: true },
    lobe: 'limbic'
  },
  {
    key: 'ent_nagarjuna',
    name: 'Nagarjuna',
    type: 'restaurant',
    aliases: ['nagarjuna indiranagar', 'nagarjuna'],
    summary: 'Iconic Andhra restaurant in Bangalore known for fiery meals and biryani.',
    props: { domain: 'Food Preferences', rating_10: 8.9, sentiment: 'good', demo_seed: true },
    lobe: 'limbic'
  },
  {
    key: 'ent_biryani',
    name: 'Andhra Chicken Biryani',
    type: 'dish',
    aliases: ['chicken biryani', 'andhra biryani'],
    summary: 'Post-PR celebratory comfort dish shared with friends after heavy leg days.',
    props: { domain: 'Food Preferences', rating_10: 9.4, sentiment: 'good', demo_seed: true },
    lobe: 'limbic'
  },
  {
    key: 'ent_deadlift',
    name: 'Deadlift 140kg',
    type: 'event',
    aliases: ['deadlift', '140kg deadlift'],
    summary: 'Strength milestone hitting 140kg x 3 reps cleanly after months of hip-hinge work.',
    props: { domain: 'Health & Fitness', rating_10: 9.1, sentiment: 'good', demo_seed: true },
    lobe: 'cerebellum',
    start_date: '2026-04-12'
  },
  {
    key: 'ent_goldsgym',
    name: "Gold's Gym Indiranagar",
    type: 'org',
    aliases: ['golds gym', "gold's gym"],
    summary: 'Primary strength training facility for 6:30 AM barbell sessions.',
    props: { domain: 'Health & Fitness', rating_10: 7.5, sentiment: 'neutral', demo_seed: true },
    lobe: 'cerebellum'
  }
];

export const DEMO_EDGES: DemoEdgeSpec[] = [
  // Level 0 -> Level 1 (Me -> 10 Domain Hubs)
  { srcKey: 'me', dstKey: 'hub_career', relation: 'works_in' },
  { srcKey: 'me', dstKey: 'hub_finance', relation: 'manages' },
  { srcKey: 'me', dstKey: 'hub_relocation', relation: 'aiming_for' },
  { srcKey: 'me', dstKey: 'hub_mind', relation: 'reflected_on' },
  { srcKey: 'me', dstKey: 'hub_media', relation: 'enjoys' },
  { srcKey: 'me', dstKey: 'hub_travel', relation: 'travels_to' },
  { srcKey: 'me', dstKey: 'hub_photography', relation: 'passionate_about' },
  { srcKey: 'me', dstKey: 'hub_dating', relation: 'explores' },
  { srcKey: 'me', dstKey: 'hub_food', relation: 'has_preference' },
  { srcKey: 'me', dstKey: 'hub_fitness', relation: 'trains' },

  // Level 1 -> Level 2 (Hubs -> Categories)
  { srcKey: 'hub_career', dstKey: 'cat_tech_stack', relation: 'category' },
  { srcKey: 'hub_career', dstKey: 'cat_colleagues', relation: 'category' },
  { srcKey: 'hub_finance', dstKey: 'cat_investments', relation: 'category' },
  { srcKey: 'hub_relocation', dstKey: 'cat_target_countries', relation: 'category' },
  { srcKey: 'hub_mind', dstKey: 'cat_reflection', relation: 'category' },
  { srcKey: 'hub_media', dstKey: 'cat_films', relation: 'category' },
  { srcKey: 'hub_media', dstKey: 'cat_tv', relation: 'category' },
  { srcKey: 'hub_media', dstKey: 'cat_books', relation: 'category' },
  { srcKey: 'hub_travel', dstKey: 'cat_destinations', relation: 'category' },
  { srcKey: 'hub_photography', dstKey: 'cat_camera', relation: 'category' },
  { srcKey: 'hub_dating', dstKey: 'cat_connections', relation: 'category' },
  { srcKey: 'hub_food', dstKey: 'cat_restaurants', relation: 'category' },
  { srcKey: 'hub_fitness', dstKey: 'cat_strength', relation: 'category' },

  // Level 2 -> Level 3 (Categories -> Leaf Entities)
  { srcKey: 'cat_tech_stack', dstKey: 'ent_typescript', relation: 'skill', occurred_on: '2025-02-10' },
  { srcKey: 'cat_tech_stack', dstKey: 'ent_nextjs', relation: 'skill', occurred_on: '2025-05-18' },
  { srcKey: 'cat_colleagues', dstKey: 'ent_ananya', relation: 'colleague', occurred_on: '2026-03-14' },
  { srcKey: 'cat_investments', dstKey: 'ent_nifty_sip', relation: 'asset', occurred_on: '2025-01-05' },
  { srcKey: 'cat_target_countries', dstKey: 'ent_japan', relation: 'target_country', occurred_on: '2026-08-20' },
  { srcKey: 'cat_reflection', dstKey: 'ent_deep_work', relation: 'reflection', occurred_on: '2026-09-14' },
  { srcKey: 'cat_films', dstKey: 'ent_bladerunner', relation: 'movie', occurred_on: '2024-09-21', props: { rating_10: 9.5, sentiment: 'good' } },
  { srcKey: 'cat_films', dstKey: 'ent_seven_samurai', relation: 'movie', occurred_on: '2025-11-12', props: { rating_10: 9.4, sentiment: 'good' } },
  { srcKey: 'cat_tv', dstKey: 'ent_severance', relation: 'series', occurred_on: '2026-02-19', props: { rating_10: 9.1, sentiment: 'good' } },
  { srcKey: 'cat_books', dstKey: 'ent_atomic_habits', relation: 'platform', occurred_on: '2024-07-08', props: { rating_10: 8.4, sentiment: 'good' } },
  { srcKey: 'cat_destinations', dstKey: 'ent_kyoto', relation: 'destination', occurred_on: '2025-11-08', props: { rating_10: 9.6, sentiment: 'good' } },
  { srcKey: 'cat_destinations', dstKey: 'ent_bangalore', relation: 'destination', occurred_on: '2024-06-22' },
  { srcKey: 'cat_camera', dstKey: 'ent_nikon_z50', relation: 'equipment', occurred_on: '2024-06-22', props: { rating_10: 9.0, sentiment: 'good' } },
  { srcKey: 'cat_camera', dstKey: 'ent_35mm_lens', relation: 'equipment', occurred_on: '2025-11-08', props: { rating_10: 9.3, sentiment: 'good' } },
  { srcKey: 'cat_connections', dstKey: 'ent_rohan', relation: 'connection', occurred_on: '2026-04-12', props: { sentiment: 'good' } },
  { srcKey: 'cat_connections', dstKey: 'ent_meera', relation: 'connection', occurred_on: '2026-07-04', props: { sentiment: 'good' } },
  { srcKey: 'cat_restaurants', dstKey: 'ent_nagarjuna', relation: 'restaurant', occurred_on: '2026-04-12', props: { rating_10: 8.9, sentiment: 'good' } },
  { srcKey: 'cat_restaurants', dstKey: 'ent_biryani', relation: 'favorite_dish', occurred_on: '2026-04-12', props: { rating_10: 9.4, sentiment: 'good' } },
  { srcKey: 'cat_strength', dstKey: 'ent_deadlift', relation: 'exercise', occurred_on: '2026-04-12', props: { rating_10: 9.1, sentiment: 'good' } },
  { srcKey: 'cat_strength', dstKey: 'ent_goldsgym', relation: 'facility', occurred_on: '2026-06-02', props: { rating_10: 5.5, sentiment: 'bad', quote: 'Too crowded after 7:30 AM' } },

  // Cross-Lobe & Semantic Bridges (creating rich interdisciplinary connectome pathways)
  { srcKey: 'ent_nikon_z50', dstKey: 'ent_35mm_lens', relation: 'has_lens', occurred_on: '2025-11-08' },
  { srcKey: 'ent_nikon_z50', dstKey: 'ent_kyoto', relation: 'photographed_in', occurred_on: '2025-11-08' },
  { srcKey: 'ent_35mm_lens', dstKey: 'ent_bladerunner', relation: 'inspired_by', occurred_on: '2025-11-12' },
  { srcKey: 'ent_kyoto', dstKey: 'ent_japan', relation: 'located_in', occurred_on: '2025-11-08' },
  { srcKey: 'ent_rohan', dstKey: 'ent_goldsgym', relation: 'trains_at', occurred_on: '2026-04-12' },
  { srcKey: 'ent_rohan', dstKey: 'ent_nagarjuna', relation: 'dined_at', occurred_on: '2026-04-12' },
  { srcKey: 'ent_nagarjuna', dstKey: 'ent_biryani', relation: 'served', occurred_on: '2026-04-12', props: { rating_10: 9.4, sentiment: 'good' } },
  { srcKey: 'ent_ananya', dstKey: 'ent_nextjs', relation: 'collaborated_on', occurred_on: '2026-03-14' },
  { srcKey: 'ent_meera', dstKey: 'ent_severance', relation: 'recommended', occurred_on: '2026-02-19' },
  { srcKey: 'ent_deep_work', dstKey: 'ent_atomic_habits', relation: 'grounded_in', occurred_on: '2026-09-14' },
  { srcKey: 'ent_bangalore', dstKey: 'ent_goldsgym', relation: 'contains_venue', occurred_on: '2024-08-10' }
];

function getOnThisDayPastDate(yearsBack = 1): string {
  const now = new Date();
  const year = now.getFullYear() - yearsBack;
  const month = now.getMonth() + 1;
  const rawDay = now.getDate();
  const day = month === 2 && rawDay === 29 ? 28 : rawDay;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function buildDemoEntries(): DemoEntrySpec[] {
  const onThisDayDate = getOnThisDayPastDate(1);
  return [
    {
      key: 'entry_1',
      raw_text: 'Picked up my Nikon Z50 in Bangalore and walked Cubbon Park testing manual shutter speeds in golden hour.',
      event_date: '2024-06-22',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_nikon_z50', 'ent_bangalore']
    },
    {
      key: 'entry_2',
      raw_text: 'Finished reading Atomic Habits and redesigned my desk so Deep Work Sprint starts before checking Slack.',
      event_date: '2024-07-08',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_atomic_habits', 'ent_deep_work']
    },
    {
      key: 'entry_3',
      raw_text: "Locked in 6:30 AM barbell sessions at Gold's Gym Indiranagar, hitting 110kg x 5 on deadlifts cleanly.",
      event_date: '2024-08-10',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_goldsgym', 'ent_deadlift']
    },
    {
      key: 'entry_4',
      raw_text: 'Rewatched Blade Runner 2049 on a rainy night — reminded me why clean 35mm neon framing beats over-edited shots.',
      event_date: '2024-09-21',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_bladerunner']
    },
    {
      key: 'entry_5',
      raw_text: 'Started automating Rs 45,000/month into Nifty 50 Index SIP while mapping out long-term international relocation options.',
      event_date: '2025-01-05',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_nifty_sip']
    },
    {
      key: 'entry_6',
      raw_text: 'Deep-dived into TypeScript strict type systems and Next.js server streaming to keep my personal tools snappy.',
      event_date: '2025-05-18',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_typescript', 'ent_nextjs']
    },
    {
      key: 'entry_7',
      raw_text: 'Spent a crisp autumn morning in Kyoto photographing Yasaka Pagoda with the Nikon Z50 and 35mm f/1.8 Prime.',
      event_date: '2025-11-08',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_kyoto', 'ent_japan', 'ent_nikon_z50', 'ent_35mm_lens']
    },
    {
      key: 'entry_8',
      raw_text: 'Watched Seven Samurai in Kyoto right after walking the old wooden alleys — Kurosawa weather and composition hit differently in Japan.',
      event_date: '2025-11-12',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_seven_samurai', 'ent_kyoto', 'ent_japan']
    },
    {
      key: 'entry_9',
      raw_text: 'On this day reflection: reviewed my TypeScript architecture notes and photography roll from Kyoto to keep creative curiosity alive.',
      event_date: onThisDayDate,
      source: 'demo_seed',
      entityKeys: ['me', 'ent_typescript', 'ent_kyoto', 'ent_nikon_z50']
    },
    {
      key: 'entry_10',
      raw_text: 'Meera Nair recommended Severance over pour-over coffee — binged three episodes and felt weirdly inspired for my memory graph.',
      event_date: '2026-02-19',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_meera', 'ent_severance']
    },
    {
      key: 'entry_11',
      raw_text: 'Whiteboarded the Next.js GraphRAG architecture with Ananya Rao; cutting out redundant LLM hops made recall feel instant.',
      event_date: '2026-03-14',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_ananya', 'ent_nextjs']
    },
    {
      key: 'entry_12',
      raw_text: 'Pulled a clean Deadlift 140kg x 3 with Rohan Verma spotting, then celebrated with Andhra Chicken Biryani at Nagarjuna.',
      event_date: '2026-04-12',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_deadlift', 'ent_rohan', 'ent_nagarjuna', 'ent_biryani', 'ent_goldsgym']
    },
    {
      key: 'entry_13',
      raw_text: 'Updated my relocation plan: shifting focus from London toward Japan engineering roles in Q4 2026 after Kyoto felt like home.',
      event_date: '2026-08-20',
      source: 'demo_seed',
      entityKeys: ['me', 'ent_japan', 'ent_kyoto', 'ent_deep_work']
    }
  ];
}

export const DEMO_FACTS: DemoFactSpec[] = [
  // 3 Historical Superseded Facts (for Reconsolidation Diffs)
  {
    entityKey: 'ent_nikon_z50',
    key: 'primary_lens',
    value: 'Kit 16-50mm f/3.5-6.3 VR',
    as_of: '2024-06-22',
    valid_from: '2024-06-22',
    valid_to: '2025-11-08',
    invalidated_at: '2025-11-08T10:30:00.000Z'
  },
  {
    entityKey: 'ent_nikon_z50',
    key: 'primary_lens',
    value: '35mm f/1.8 Prime (street & low-light)',
    as_of: '2025-11-08',
    valid_from: '2025-11-08',
    supersedesPrevious: true
  },
  {
    entityKey: 'ent_deadlift',
    key: 'working_max',
    value: '110kg x 5 reps',
    as_of: '2024-08-10',
    valid_from: '2024-08-10',
    valid_to: '2026-04-12',
    invalidated_at: '2026-04-12T08:00:00.000Z'
  },
  {
    entityKey: 'ent_deadlift',
    key: 'working_max',
    value: '140kg x 3 reps clean form',
    as_of: '2026-04-12',
    valid_from: '2026-04-12',
    supersedesPrevious: true
  },
  {
    entityKey: 'me',
    key: 'relocation_timeline',
    value: 'Explore London engineering roles in 2025',
    as_of: '2024-11-15',
    valid_from: '2024-11-15',
    valid_to: '2026-08-20',
    invalidated_at: '2026-08-20T18:00:00.000Z'
  },
  {
    entityKey: 'me',
    key: 'relocation_timeline',
    value: 'Target Tokyo AI & Systems roles in Q4 2026',
    as_of: '2026-08-20',
    valid_from: '2026-08-20',
    supersedesPrevious: true
  },

  // 12 Active Discrete Facts across domains
  { entityKey: 'me', key: 'city_base', value: 'Bangalore (Indiranagar)', as_of: '2024-06-22', valid_from: '2024-06-22' },
  { entityKey: 'me', key: 'primary_stack', value: 'TypeScript, Next.js, Postgres pgvector', as_of: '2025-05-18', valid_from: '2025-05-18' },
  { entityKey: 'me', key: 'monthly_sip_target', value: 'Rs 45,000/month in Nifty 50 Index SIP', as_of: '2025-01-05', valid_from: '2025-01-05' },
  { entityKey: 'me', key: 'gym_cadence', value: '4x weekly strength training at 6:30 AM', as_of: '2026-04-12', valid_from: '2026-04-12' },
  { entityKey: 'me', key: 'photography_style', value: 'Low-light street & architectural minimalism', as_of: '2025-11-08', valid_from: '2025-11-08' },
  { entityKey: 'me', key: 'cinema_taste', value: 'Atmospheric sci-fi and deliberate Kurosawa pacing', as_of: '2025-11-12', valid_from: '2025-11-12' },
  { entityKey: 'me', key: 'focus_ritual', value: '90-minute Deep Work Sprint before noon', as_of: '2026-09-14', valid_from: '2026-09-14' },
  { entityKey: 'ent_nikon_z50', key: 'sensor', value: '20.9MP APS-C DX CMOS', as_of: '2024-06-22', valid_from: '2024-06-22' },
  { entityKey: 'ent_japan', key: 'language_prep', value: 'JLPT N4 conversational study', as_of: '2026-08-20', valid_from: '2026-08-20' },
  { entityKey: 'ent_nifty_sip', key: 'allocation', value: 'Core long-term equity compounding', as_of: '2025-01-05', valid_from: '2025-01-05' },
  { entityKey: 'ent_nagarjuna', key: 'go_to_order', value: 'Andhra Chicken Biryani + chilli chicken', as_of: '2026-04-12', valid_from: '2026-04-12' },
  { entityKey: 'ent_goldsgym', key: 'peak_crowd_friction', value: 'Squat racks congested after 7:30 AM', as_of: '2026-06-02', valid_from: '2026-06-02' }
];

export const DEMO_CLUSTER_SPECS = [
  {
    name: 'Visual Craft & Kyoto Lenswork',
    summary: 'Connecting Nikon Z50, 35mm f/1.8 Prime, Kyoto street walks, and Blade Runner 2049 visual framing.',
    entityKeys: ['ent_nikon_z50', 'ent_35mm_lens', 'ent_kyoto', 'ent_bladerunner', 'ent_seven_samurai']
  },
  {
    name: 'Systems Engineering & Tokyo Horizon',
    summary: 'Linking TypeScript, Next.js, Ananya Rao, Deep Work Sprint, and Japan Q4 2026 relocation.',
    entityKeys: ['ent_typescript', 'ent_nextjs', 'ent_ananya', 'ent_deep_work', 'ent_japan']
  },
  {
    name: 'Barbell Rituals & Indiranagar Circle',
    summary: "Morning strength blocks at Gold's Gym Indiranagar with Rohan Verma followed by Nagarjuna meals.",
    entityKeys: ['ent_deadlift', 'ent_goldsgym', 'ent_rohan', 'ent_nagarjuna', 'ent_biryani']
  }
];

export function buildDemoMindState(entityIdByKey: Map<string, string>): MindState {
  const nowIso = new Date().toISOString();
  const z50Id = entityIdByKey.get('ent_nikon_z50') || 'demo-z50';
  const deadliftId = entityIdByKey.get('ent_deadlift') || 'demo-deadlift';
  const meId = entityIdByKey.get('me') || 'demo-me';

  return {
    vectors: {
      career_score: 82,
      finance_score: 74,
      fitness_score: 68,
      execution_score: 71,
      mindset_score: 79,
      daily_thought:
        'My Kyoto roll and Next.js architecture notes prove I do my sharpest work in quiet 90-minute mornings—now I just need to protect my 6:30 AM gym slot and Tokyo prep with the same discipline.',
      updated_at: nowIso
    },
    tensions: [
      {
        id: 'tension-demo-1',
        dimension: 'execution_ambition',
        headline: 'Tokyo Q4 Relocation vs. Unscheduled Language Prep',
        analysis:
          'You shifted your relocation target to Tokyo in Q4 2026 and sharpened your Next.js + TypeScript stack, yet Japan JLPT prep appears less consistently than coding sprints.',
        actionable_directive: 'Anchor 25 minutes of Japanese study directly after your morning Deep Work Sprint.',
        severity: 'critical',
        related_entities: ['Japan', 'Deep Work Sprint', 'TypeScript']
      },
      {
        id: 'tension-demo-2',
        dimension: 'health_vitality',
        headline: '140kg Strength Peak vs. Morning Gym Congestion',
        analysis:
          "You hit a clean 140kg deadlift PR with Rohan Verma, but Gold's Gym Indiranagar rack congestion after 7:30 AM creates friction whenever morning sessions slip.",
        actionable_directive: 'Lock barbell warmups at 6:30 AM sharp on lifting days with Rohan.',
        severity: 'moderate',
        related_entities: ['Deadlift 140kg', "Gold's Gym Indiranagar", 'Rohan Verma']
      },
      {
        id: 'tension-demo-3',
        dimension: 'career_wealth',
        headline: 'Index Compounding vs. International Move Liquidity',
        analysis:
          'Automated Nifty 50 Index SIP builds long-term equity, while a Q4 Japan relocation requires liquid runway reserves alongside investments.',
        actionable_directive: 'Pair your monthly SIP with a dedicated Tokyo relocation cash buffer.',
        severity: 'observation',
        related_entities: ['Nifty 50 Index SIP', 'Japan']
      }
    ],
    prediction_errors: [
      {
        id: 'pe-demo-1',
        title: "Gold's Gym Indiranagar: schedule friction",
        expected: '4x weekly 6:30 AM barbell consistency',
        observed: 'Peak crowd friction logged after 7:30 AM (rating 5.5/10)',
        delta_severity: 'medium',
        related_entities: ["Gold's Gym Indiranagar", 'Deadlift 140kg'],
        detected_at: nowIso
      },
      {
        id: 'pe-demo-2',
        title: 'Japan relocation readiness check',
        expected: 'Target Tokyo AI & Systems roles in Q4 2026 + JLPT N4 prep',
        observed: 'High TypeScript/Next.js output, zero recent JLPT study logs',
        delta_severity: 'high',
        related_entities: ['Japan', 'TypeScript', 'Next.js'],
        detected_at: nowIso
      },
      {
        id: 'pe-demo-3',
        title: 'Nikon Z50 lens calibration shift',
        expected: 'Kit 16-50mm f/3.5-6.3 VR workflow',
        observed: 'Replaced by 35mm f/1.8 Prime for Kyoto & low-light street shooting',
        delta_severity: 'low',
        related_entities: ['Nikon Z50', '35mm f/1.8 Prime', 'Kyoto'],
        detected_at: nowIso
      }
    ],
    pattern_alerts: [
      {
        id: 'pat-demo-1',
        pattern_name: 'Cross-Lobe Bridge: Visual Craft & Travel',
        signal_strength: '3 brain lobes · bridge',
        summary:
          'Nikon Z50 and 35mm f/1.8 Prime bridge Occipital photography, Parietal travel in Kyoto, and Temporal aesthetics from Blade Runner 2049.',
        lobe: 'occipital',
        related_entities: ['Nikon Z50', '35mm f/1.8 Prime', 'Kyoto', 'Blade Runner 2049']
      },
      {
        id: 'pat-demo-2',
        pattern_name: 'Social Ritual: Heavy Lifts → Biryani Reward',
        signal_strength: '3 entries · recurring',
        summary:
          'Rohan Verma consistently anchors both Cerebellum barbell milestones and Limbic celebratory dinners at Nagarjuna.',
        lobe: 'limbic',
        related_entities: ['Rohan Verma', 'Deadlift 140kg', 'Nagarjuna', 'Andhra Chicken Biryani']
      },
      {
        id: 'pat-demo-3',
        pattern_name: 'Cognitive Gravity in Frontal Lobe',
        signal_strength: '6 active nodes · dominant',
        summary:
          'Your strongest executive cluster connects TypeScript, Next.js, Ananya Rao, Nifty 50 Index SIP, and Japan relocation strategy.',
        lobe: 'frontal',
        related_entities: ['TypeScript', 'Next.js', 'Ananya Rao', 'Japan']
      }
    ],
    reconsolidation_diffs: [
      {
        id: 'diff-demo-1',
        entity_id: z50Id,
        entity_name: 'Nikon Z50',
        key: 'primary_lens',
        previous_value: 'Kit 16-50mm f/3.5-6.3 VR',
        current_value: '35mm f/1.8 Prime (street & low-light)',
        changed_at: '2025-11-08T10:30:00.000Z'
      },
      {
        id: 'diff-demo-2',
        entity_id: deadliftId,
        entity_name: 'Deadlift 140kg',
        key: 'working_max',
        previous_value: '110kg x 5 reps',
        current_value: '140kg x 3 reps clean form',
        changed_at: '2026-04-12T08:00:00.000Z'
      },
      {
        id: 'diff-demo-3',
        entity_id: meId,
        entity_name: 'Me',
        key: 'relocation_timeline',
        previous_value: 'Explore London engineering roles in 2025',
        current_value: 'Target Tokyo AI & Systems roles in Q4 2026',
        changed_at: '2026-08-20T18:00:00.000Z'
      }
    ],
    lastSynthesized: nowIso
  };
}
