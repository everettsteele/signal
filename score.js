require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env.shared') });
// Pass 3: Meridian filter scoring — one Claude call per cluster.

const Anthropic = require('@anthropic-ai/sdk');
const { PASS_3_SCORING } = require('./prompts');

const client = new Anthropic();

/**
 * Format a cluster for Claude scoring.
 */
function formatCluster(cluster) {
  return JSON.stringify({
    cluster_name: cluster.cluster_name,
    problem_description: cluster.problem_description,
    frequency: cluster.frequency,
    emotional_intensity_avg: cluster.emotional_intensity_avg,
    current_solutions_mentioned: cluster.current_solutions_mentioned,
    app_gap: cluster.app_gap,
    app_gap_explanation: cluster.app_gap_explanation,
  }, null, 2);
}

/**
 * Score all clusters against the Meridian filter.
 * Returns scored cluster array sorted by total_score descending.
 */
async function scoreClusters(clusters) {
  console.log(`[score] scoring ${clusters.length} clusters...`);
  const scored = [];

  for (let i = 0; i < clusters.length; i++) {
    const cluster = clusters[i];
    console.log(`[score]   ${i + 1}/${clusters.length}: ${cluster.cluster_name}`);

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2048,
        system: PASS_3_SCORING,
        messages: [{ role: 'user', content: formatCluster(cluster) }],
      });

      const text = response.content[0]?.text || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.warn(`[score] cluster "${cluster.cluster_name}": no JSON found, skipping`);
        continue;
      }

      const scores = JSON.parse(jsonMatch[0]);
      const total = (scores.reach || 0) + (scores.urgency || 0) + (scores.gap || 0) +
                    (scores.buildability || 0) + (scores.monetization || 0);

      let verdict;
      if (total >= 35) verdict = 'high-signal';
      else if (total >= 25) verdict = 'worth-investigating';
      else verdict = 'low-signal';

      scored.push({
        ...cluster,
        reach: scores.reach,
        urgency: scores.urgency,
        gap: scores.gap,
        buildability: scores.buildability,
        monetization: scores.monetization,
        total_score: total,
        verdict,
      });
    } catch (err) {
      console.warn(`[score] cluster "${cluster.cluster_name}" failed: ${err.message}`);
    }
  }

  scored.sort((a, b) => b.total_score - a.total_score);
  console.log(`[score] scoring complete — ${scored.length} clusters scored`);
  return scored;
}

module.exports = { scoreClusters };
