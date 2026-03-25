require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env.shared') });
// Pass 1: Friction signal extraction — batches of 50 posts per Claude call.

const Anthropic = require('@anthropic-ai/sdk');
const { PASS_1_EXTRACTION } = require('./prompts');

const client = new Anthropic();

/**
 * Format a batch of posts into a numbered list for Claude.
 */
function formatBatch(posts, offset) {
  return posts.map((p, i) => {
    const topComment = p.top_comments[0] || '(no comments)';
    return `[${offset + i + 1}] r/${p.subreddit} | ${p.upvotes} upvotes | Title: ${p.title} | Body: ${p.body} | Top comment: ${topComment}`;
  }).join('\n');
}

/**
 * Extract friction signals from all posts via batched Claude calls.
 * Returns flat array of signal objects.
 */
async function extractSignals(posts) {
  const BATCH_SIZE = 50;
  const allSignals = [];

  for (let i = 0; i < posts.length; i += BATCH_SIZE) {
    const batch = posts.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(posts.length / BATCH_SIZE);
    console.log(`[extract] processing batch ${batchNum}/${totalBatches} (${batch.length} posts)...`);

    const formatted = formatBatch(batch, i);

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: PASS_1_EXTRACTION,
        messages: [{ role: 'user', content: formatted }],
      });

      const text = response.content[0]?.text || '';
      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        console.warn(`[extract] batch ${batchNum}: no JSON array found, skipping`);
        continue;
      }

      const signals = JSON.parse(jsonMatch[0]);
      allSignals.push(...signals);
      console.log(`[extract]   batch ${batchNum}: ${signals.length} signals found`);
    } catch (err) {
      console.warn(`[extract] batch ${batchNum} failed: ${err.message} — skipping`);
    }
  }

  console.log(`[extract] total signals extracted: ${allSignals.length}`);
  return allSignals;
}

module.exports = { extractSignals };
