import assert from 'node:assert/strict';
import {
  compileHippocampusDataset,
  serializeExamplesToJsonl,
} from '../src/lib/neocortex/dataset-compiler';
import {
  buildBootstrapPreview,
  createSampleChatGptExport,
  parseChatExportPayload,
  redactSensitiveSecrets,
} from '../src/lib/chatgpt-import';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

console.log('\n=== Neocortex Dataset Compiler & ChatGPT Life Bootstrap Test Suite ===\n');

test('1. Compiles balanced 6-axis Hippocampus corpus with deterministic split & Modelfile', () => {
  const dataset = compileHippocampusDataset({
    userName: 'Dheeraj',
    meId: 'me-1',
    entities: [
      { id: 'me-1', name: 'Dheeraj', type: 'person', props: { is_user: true } },
      { id: 'hub-1', name: 'Travel & Places', type: 'concept', isDomainHub: true },
      {
        id: 'e-ooty',
        name: 'Ooty Trip',
        type: 'event',
        summary: 'Unforgettable monsoon road trip to Ooty with close friends.',
        props: {
          affect: { valence: 0.85, arousal: 0.8, emotion: 'joy', isFlashbulb: true },
          perspectives: [
            {
              id: 'p1',
              text: 'Looking back, that trip taught me to slow down instead of chasing metrics.',
              createdAt: '2026-12-20T10:00:00Z',
            },
          ],
        },
      },
      {
        id: 'e-camera',
        name: 'Nikon Z50',
        type: 'object',
        summary: 'Mirrorless camera I carry on mountain trips.',
      },
    ],
    edges: [
      { src: 'me-1', dst: 'e-ooty', relation: 'experienced' },
      { src: 'e-ooty', dst: 'e-camera', relation: 'used' },
    ],
    entries: [
      {
        id: 'ent-1',
        raw_text:
          'We drove up the hairpin bends to Ooty through heavy mist and drank filter coffee at dawn. I felt completely alive.',
        event_date: '2025-07-12',
      },
      {
        id: 'ent-2',
        raw_text:
          'Spent the whole Sunday building Exocortex and realized I want my memories to stay local and truly become mine over time.',
        event_date: '2026-12-22',
      },
    ],
    facts: [
      { entity_id: 'me-1', key: 'home_city', value: 'Bangalore' },
      { entity_id: 'e-ooty', key: 'resort', value: 'Sterling Ooty Fern Hill Resort' },
      { entity_id: 'e-ooty', key: 'season', value: 'Monsoon' },
    ],
    fingerprint: {
      userName: 'Dheeraj',
      updatedAt: '2026-12-24T00:00:00Z',
      voiceCadence: {
        avgWordsPerSentence: 14,
        style: 'direct, reflective, high-agency',
        traits: ['grounded', 'concise'],
      },
      coreValues: ['Building & Craft', 'Autonomy', 'Deep Memory'],
      energyGivers: ['Mountain road trips', 'Deep coding sessions'],
      energyDrainers: ['Shallow busywork'],
      personalPrinciples: ['Build things that compound over decades.'],
      blindSpots: ['Overcommitting to parallel tracks'],
      evolvedPerspectives: [],
      promptBlock: '',
    },
    mindState: {
      vectors: {
        career_score: 72,
        finance_score: 64,
        fitness_score: 51,
        execution_score: 68,
        mindset_score: 79,
      },
      tensions: [
        {
          severity: 'high',
          headline: 'Deep focus vs scattered quests',
          actionable_directive: 'Ship one flagship pillar completely before starting the next.',
        },
      ],
    },
    savedHeuristics: [
      {
        id: 'h1',
        domain: 'Sleep & clarity',
        text: 'Offline mountain weekends restore more clarity than three weeks of grinding.',
        createdAt: '2026-12-24T00:00:00Z',
      },
    ],
  });

  assert.ok(dataset.totalExamples >= 14, `Expected >= 14 pairs, got ${dataset.totalExamples}`);
  assert.ok(dataset.trainExamples.length > dataset.validExamples.length);
  assert.ok(dataset.validExamples.length >= 4, 'Valid set must have >= 4 examples for MLX eval');
  assert.ok(dataset.axisCounts.identity >= 2);
  assert.ok(dataset.axisCounts.episodic >= 2);
  assert.ok(dataset.axisCounts.relational >= 2);
  assert.ok(dataset.axisCounts.reconsolidation >= 2);
  assert.ok(dataset.axisCounts.tensions >= 2);
  assert.ok(dataset.axisCounts.epistemic_honesty >= 4);
  assert.ok(dataset.ollamaModelfile.includes('FROM qwen2.5:3b'));
  assert.ok(dataset.qualityScore >= 50);

  const jsonl = serializeExamplesToJsonl(dataset.trainExamples);
  const lines = jsonl.trim().split('\n');
  assert.equal(lines.length, dataset.trainExamples.length);
  const firstParsed = JSON.parse(lines[0]);
  assert.equal(firstParsed.messages.length, 3);
  assert.equal(firstParsed.messages[0].role, 'system');
});

test('2. Parses ChatGPT DAG tree format and applies Salience Firewall cleanly', () => {
  const sample = createSampleChatGptExport();
  const parsed = parseChatExportPayload(sample);
  assert.equal(parsed.format, 'chatgpt');
  assert.equal(parsed.conversations.length, 10);

  const preview = buildBootstrapPreview(sample, { salienceThreshold: 42 });
  assert.equal(preview.totalConversations, 10);
  // The 5 personal conversations should be kept; the 5 code/trivia ones should be filtered!
  assert.equal(preview.recommendedCount, 5, `Expected 5 personal chats kept, got ${preview.recommendedCount}`);
  assert.equal(preview.filteredCount, 5, `Expected 5 noise chats filtered, got ${preview.filteredCount}`);
  assert.ok(preview.noiseBreakdown.code_debug >= 3, 'Should catch TS/SQL/Regex code chats as code_debug');
  assert.ok(preview.eraHistogram.length >= 4, 'Should span multiple historical quarters');

  const keptTitles = preview.conversations.filter((c) => c.recommended).map((c) => c.title);
  assert.ok(keptTitles.some((t) => t.includes('Bangalore')));
  assert.ok(keptTitles.some((t) => t.includes('Kyoto')));
  assert.ok(!keptTitles.some((t) => t.includes('TypeScript')));
  assert.ok(!keptTitles.some((t) => t.includes('Kazakhstan')));
});

test('3. Parses Anthropic Claude conversations.json format cleanly', () => {
  const claudeExport = [
    {
      uuid: 'claude-conv-1',
      name: 'Career reset & moving back home',
      created_at: '2025-09-14T11:20:00Z',
      updated_at: '2025-09-14T11:45:00Z',
      chat_messages: [
        {
          sender: 'human',
          text: "I've been feeling burnt out at my job lately and talked to my mom about taking a 3-month sabbatical in Mysore to rebuild my health.",
          created_at: '2025-09-14T11:20:00Z',
        },
        {
          sender: 'assistant',
          text: 'Taking space to reflect on burnout is wise.',
          created_at: '2025-09-14T11:21:00Z',
        },
        {
          sender: 'human',
          text: 'I decided I want to prioritize my sleep and ship my own open-source project Exocortex before next winter.',
          created_at: '2025-09-14T11:30:00Z',
        },
      ],
    },
  ];

  const preview = buildBootstrapPreview(claudeExport);
  assert.equal(preview.format, 'claude');
  assert.equal(preview.recommendedCount, 1);
  assert.equal(preview.conversations[0].eventDate, '2025-09-14');
  assert.equal(preview.conversations[0].era, '2025 Q3');
  assert.ok(
    preview.conversations[0].entities.some((e) => e.name === 'Exocortex'),
    'Should extract personal project Exocortex'
  );
});

test('4. Redacts API keys, JWTs, emails, and phone numbers in Privacy Guard', () => {
  const raw =
    'My email is test@example.com, key sk-proj-abcdef1234567890XYZ, phone +91 98765 43210, and token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc1234567890';
  const { redacted, count } = redactSensitiveSecrets(raw);
  assert.ok(count >= 4, `Expected >= 4 redactions, got ${count}`);
  assert.ok(!redacted.includes('test@example.com'));
  assert.ok(!redacted.includes('sk-proj-abcdef1234567890XYZ'));
  assert.ok(!redacted.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(redacted.includes('[REDACTED]'));
});

test('5. Respects idempotency deduplication for already-imported external IDs', () => {
  const sample = createSampleChatGptExport();
  const preview = buildBootstrapPreview(sample, {
    existingExternalIds: new Set(['sample-1', 'sample-3']),
  });
  assert.equal(preview.noiseBreakdown.duplicate, 2);
  assert.equal(preview.recommendedCount, 3);
});

test('6. Parses Anthropic 2026 Claude memories-000.zip format & weighted domain scoring', () => {
  const claudeMemories = {
    account_uuid: 'acc-1',
    conversations_memory:
      '**Work context**\nDheeraj is a software developer at TransUnion working on backend systems.\n\n**Personal context**\nPassionate about photography, fitness, and building Exocortex.',
    memory_files: [
      {
        path: '/people/mother.md',
        content: 'Mom lives in Mysore and loved the Ooty family trip.',
        updated_at: '2026-10-20T08:00:00Z',
      },
      {
        path: '/topics/fitness.md',
        content: 'Committed to strength training 4 days a week and hitting protein targets.',
        updated_at: '2026-12-23T08:00:00Z',
      },
    ],
  };

  const preview = buildBootstrapPreview(claudeMemories);
  assert.equal(preview.format, 'claude_memories');
  assert.equal(preview.totalConversations, 4);
  assert.equal(preview.recommendedCount, 4);
  const fitnessMem = preview.conversations.find((c) => c.title.includes('Fitness'));
  assert.ok(fitnessMem);
  assert.equal(fitnessMem.domain, 'Health & Fitness');
  const momMem = preview.conversations.find((c) => c.title.includes('Mother'));
  assert.ok(momMem);
  assert.ok(momMem.entities.some((e) => e.name === 'Mother' && e.type === 'person'));
});

console.log(`\nAll ${passed} Neocortex & Life Bootstrap test suites passed!\n`);
