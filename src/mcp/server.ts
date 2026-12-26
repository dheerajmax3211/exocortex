#!/usr/bin/env tsx
/**
 * Exocortex MCP Server (Stdio JSON-RPC 2.0)
 * Exposes your personal knowledge graph to Claude Desktop, Cursor, and Antigravity.
 *
 * Usage:
 *   npm run mcp
 */
import * as readline from 'node:readline';
import { createClient } from '@supabase/supabase-js';
import { buildCognitiveFingerprint } from '../lib/cognitive-memory';
import { isDomainHubName, isCategoryName } from '../lib/graph-hierarchy';
import { detectHardwareInfo, getServerStatus, listSnapshots } from '../lib/server/neocortex-manager';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('[exocortex-mcp] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);

async function resolveDefaultUserId(): Promise<string> {
  if (process.env.EXOCORTEX_USER_ID) return process.env.EXOCORTEX_USER_ID;
  const { data } = await supabase.auth.admin.listUsers({ perPage: 1 });
  const firstUser = data?.users?.[0];
  if (!firstUser) throw new Error('No user found in Supabase Auth');
  return firstUser.id;
}

const TOOLS = [
  {
    name: 'search_memories',
    description: 'Search entities, summaries, and facts in the user personal knowledge graph by keyword.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword or entity name to search for' },
        limit: { type: 'number', description: 'Max results (default 10)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_entity_profile',
    description: 'Get full details, active facts, fact history, and connected relationships for a named entity.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Entity name (e.g. "Nikon Z50", "Rahul", "Ooty")' },
      },
      required: ['name'],
    },
  },
  {
    name: 'get_life_vectors',
    description: 'Get current subconscious life vectors (Career, Finance, Fitness, Execution, Mindset) and active cognitive tensions.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_cognitive_fingerprint',
    description: 'Get the user living Cognitive Fingerprint: core values, energy givers vs. drainers, saved personal principles, blind spots, evolved perspectives, and natural voice cadence.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_neocortex_status',
    description: 'Inspect locally trained MLX Self-LoRA Neocortex weight snapshots (.safetensors), Apple Silicon hardware readiness, and active local inference status.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'list_recent_memories',
    description: 'List the most recent raw journal/memory entries logged by the user.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Number of recent entries to return (default 10)' },
      },
    },
  },
  {
    name: 'add_memory',
    description: 'Save a new raw memory/thought directly into the user knowledge graph.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Memory text to record' },
      },
      required: ['text'],
    },
  },
];

async function handleToolCall(name: string, args: Record<string, any>) {
  const userId = await resolveDefaultUserId();

  if (name === 'search_memories') {
    const query = String(args.query || '').trim();
    const limit = Math.min(Number(args.limit || 10), 25);

    const [{ data: entities }, { data: facts }, { data: entries }] = await Promise.all([
      supabase
        .from('entities')
        .select('id, name, type, summary')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .ilike('name', `%${query}%`)
        .limit(limit),
      supabase
        .from('facts')
        .select('entity_id, key, value, valid_from')
        .eq('user_id', userId)
        .is('invalidated_at', null)
        .ilike('value', `%${query}%`)
        .limit(limit),
      supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at')
        .eq('user_id', userId)
        .ilike('raw_text', `%${query}%`)
        .order('entered_at', { ascending: false })
        .limit(5),
    ]);

    return {
      entities: entities || [],
      facts: facts || [],
      entries: entries || [],
    };
  }

  if (name === 'get_entity_profile') {
    const targetName = String(args.name || '').trim();
    const { data: entity } = await supabase
      .from('entities')
      .select('id, name, type, aliases, summary, props')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .ilike('name', `%${targetName}%`)
      .limit(1)
      .maybeSingle();

    if (!entity) return { error: `No entity found matching "${targetName}"` };

    const [{ data: facts }, { data: outEdges }, { data: inEdges }] = await Promise.all([
      supabase
        .from('facts')
        .select('key, value, valid_from, invalidated_at, learned_at')
        .eq('entity_id', entity.id)
        .order('learned_at', { ascending: false })
        .limit(30),
      supabase
        .from('edges')
        .select('relation, dst, entities!edges_dst_fkey(name, type)')
        .eq('src', entity.id)
        .is('deleted_at', null)
        .limit(20),
      supabase
        .from('edges')
        .select('relation, src, entities!edges_src_fkey(name, type)')
        .eq('dst', entity.id)
        .is('deleted_at', null)
        .limit(20),
    ]);

    return {
      entity,
      facts: facts || [],
      outgoing_edges: outEdges || [],
      incoming_edges: inEdges || [],
    };
  }

  if (name === 'get_life_vectors') {
    const { data: me } = await supabase
      .from('entities')
      .select('name, props')
      .eq('user_id', userId)
      .eq('props->>is_user', 'true')
      .is('deleted_at', null)
      .maybeSingle();

    const mindState = me?.props?.mind_state || {};
    return {
      user: me?.name || 'User',
      vectors: mindState.vectors || null,
      tensions: mindState.active_tensions || mindState.tensions || [],
    };
  }

  if (name === 'get_cognitive_fingerprint') {
    const { data: me } = await supabase
      .from('entities')
      .select('id, name, props')
      .eq('user_id', userId)
      .eq('props->>is_user', 'true')
      .is('deleted_at', null)
      .maybeSingle();

    if (!me) return { error: 'User root entity not initialized yet.' };

    const [{ data: entities }, { data: edges }, { data: entries }, { data: facts }] =
      await Promise.all([
        supabase
          .from('entities')
          .select('id, name, type, summary, props')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .limit(300),
        supabase
          .from('edges')
          .select('src, dst, relation')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .limit(600),
        supabase
          .from('entries')
          .select('id, raw_text, event_date, entered_at')
          .eq('user_id', userId)
          .order('entered_at', { ascending: false })
          .limit(80),
        supabase
          .from('facts')
          .select('entity_id, key, value')
          .eq('user_id', userId)
          .is('invalidated_at', null)
          .limit(150),
      ]);

    const props = (me.props || {}) as Record<string, any>;
    const mindState = props.mind_state || {};

    return buildCognitiveFingerprint({
      userName: me.name || 'User',
      meId: me.id,
      entities: (entities || []).map((e) => ({
        ...e,
        isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
        isCategory: Boolean(e.props?.is_category || isCategoryName(e.name)),
      })),
      edges: edges || [],
      entries: entries || [],
      facts: facts || [],
      savedHeuristics: Array.isArray(props.heuristics) ? props.heuristics : [],
      tensions: mindState.active_tensions || mindState.tensions || [],
    });
  }

  if (name === 'list_recent_memories') {
    const limit = Math.min(Number(args.limit || 10), 30);
    const { data: entries } = await supabase
      .from('entries')
      .select('id, raw_text, event_date, source, entered_at')
      .eq('user_id', userId)
      .order('entered_at', { ascending: false })
      .limit(limit);

    return { entries: entries || [] };
  }

  if (name === 'get_neocortex_status') {
    const hardware = detectHardwareInfo();
    const snapshots = listSnapshots(userId);
    const server = await getServerStatus();
    return {
      hardware: {
        chipName: hardware.chipName,
        totalMemoryGb: hardware.totalMemoryGb,
        isAppleSilicon: hardware.isAppleSilicon,
        mlxInstalled: hardware.mlxInstalled,
        mlxLmVersion: hardware.mlxLmVersion,
      },
      server,
      snapshots: snapshots.map((s) => ({
        id: s.id,
        version: s.version,
        label: s.label,
        baseModel: s.baseModel,
        adapterSizeMb: Number((s.adapterSizeBytes / (1024 * 1024)).toFixed(2)),
        finalTrainLoss: s.finalTrainLoss,
        finalValLoss: s.finalValLoss,
        trainCount: s.trainCount,
        createdAt: s.createdAt,
      })),
    };
  }

  if (name === 'add_memory') {
    const text = String(args.text || '').trim();
    if (!text) return { error: 'text is required' };
    const { data: entry, error } = await supabase
      .from('entries')
      .insert({
        user_id: userId,
        raw_text: text,
        source: 'mcp',
        status: 'committed',
      })
      .select('id, entered_at')
      .single();
    if (error) throw error;
    return { saved: true, entry_id: entry.id, entered_at: entry.entered_at };
  }

  throw new Error(`Unknown tool: ${name}`);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

function send(obj: any) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg: any;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }

  const { id, method, params } = msg;

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'exocortex-mcp', version: '1.0.0' },
        },
      });
    } else if (method === 'notifications/initialized') {
      // No response required for notifications
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      const result = await handleToolCall(params?.name, params?.arguments || {});
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        },
      });
    } else if (id !== undefined) {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  } catch (err: any) {
    if (id !== undefined) {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err?.message || 'Internal MCP error' },
      });
    }
  }
});
