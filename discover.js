// Signal v0.2 — Topic-driven subreddit discovery.
// Maps topic strings to relevant subreddits via Claude before collection.

const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic();

const SYSTEM_PROMPT = `You are a Reddit research assistant. Given a list of topic areas, return a JSON array of the most relevant subreddits for finding posts where people express frustration, ask for help, or describe problems they cannot solve. Prioritize subreddits where people vent about real pain rather than just discuss the topic casually. For each topic, return 3-5 subreddits. Return only a flat JSON array of subreddit names (no r/ prefix, no descriptions, no duplicates). No commentary. Example output: ["MechanicAdvice", "askcarsales", "CarComplaints", "Parenting", "daddit"]`;

/**
 * Discover relevant subreddits for a list of topics via Claude.
 * Falls back to default subreddits.js list on failure.
 */
async function discoverSubreddits(topics) {
  console.log(`[discover] topics: ${topics.join(', ')}`);

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `Topics: ${topics.join(', ')}` }],
    });

    const text = response.content[0].text.trim();
    const subreddits = JSON.parse(text);

    if (!Array.isArray(subreddits) || subreddits.length === 0) {
      throw new Error('Claude returned empty or non-array response');
    }

    // Deduplicate
    const unique = [...new Set(subreddits)];
    console.log(`[discover] subreddits selected (${unique.length}): ${unique.join(', ')}`);
    return unique;
  } catch (err) {
    console.warn(`[discover] failed to parse Claude response: ${err.message}`);
    console.warn('[discover] falling back to default subreddit list');
    return require('./subreddits');
  }
}

module.exports = { discoverSubreddits };
