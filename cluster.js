require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env.shared') });
// Pass 2: Signal clustering — single Claude call over full corpus.

const Anthropic = require('@anthropic-ai/sdk');
const { PASS_2_CLUSTERING } = require('./prompts');

const client = new Anthropic();

/**
 * Format all signals as a numbered list for Claude.
 */
function formatSignals(signals) {
  return signals.map((s, i) =>
    `[${i + 1}] signal_text: ${s.signal_text} | source_url: ${s.source_url} | emotional_intensity: ${s.emotional_intensity} | category_hint: ${s.category_hint}`
  ).join('\n');
}

/**
 * Cluster signals into named problem groups.
 * Returns array of cluster objects sorted by frequency descending.
 */
async function clusterSignals(signals) {
  console.log(`[cluster] clustering ${signals.length} signals...`);

  const formatted = formatSignals(signals);

  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 8192,
    system: PASS_2_CLUSTERING,
    messages: [{ role: 'user', content: formatted }],
  });

  const text = response.content[0]?.text || '';
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    throw new Error('Pass 2: no JSON array found in Claude response');
  }

  const clusters = JSON.parse(jsonMatch[0]);
  clusters.sort((a, b) => (b.frequency || 0) - (a.frequency || 0));

  console.log(`[cluster] ${clusters.length} clusters found`);
  return clusters;
}

module.exports = { clusterSignals };
