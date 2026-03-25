// Reddit API client — supports OAuth (preferred) and public JSON API (fallback).
// Set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET in .env.shared for OAuth.
// Public JSON API works without credentials but may be blocked on some networks.

const USER_AGENT = 'meridian-signal/1.0';
const DELAY_MS = 1000;

let oauthToken = null;
let oauthExpiry = 0;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Get OAuth token using client_credentials grant (app-only, no user needed).
 * Returns null if credentials aren't configured.
 */
async function getOAuthToken() {
  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  if (oauthToken && Date.now() < oauthExpiry) return oauthToken;

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) {
    console.warn(`[reddit] OAuth token request failed (${res.status}), falling back to public API`);
    return null;
  }

  const data = await res.json();
  oauthToken = data.access_token;
  oauthExpiry = Date.now() + (data.expires_in - 60) * 1000;
  console.log('[reddit] OAuth token acquired');
  return oauthToken;
}

/**
 * Make an authenticated or public fetch to Reddit.
 */
async function redditFetch(path) {
  const token = await getOAuthToken();

  if (token) {
    // OAuth: use oauth.reddit.com
    const url = `https://oauth.reddit.com${path}`;
    return fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'User-Agent': USER_AGENT,
      },
    });
  }

  // Public fallback
  const url = `https://www.reddit.com${path}`;
  return fetch(url, { headers: { 'User-Agent': USER_AGENT } });
}

/**
 * Map --window days to Reddit's time filter param.
 */
function windowToTimeFilter(days) {
  if (days <= 30) return 'month';
  if (days <= 365) return 'year';
  return 'all';
}

/**
 * Fetch top posts from a single subreddit.
 */
async function fetchSubreddit(sub, { timeFilter, minUpvotes, minComments }) {
  const res = await redditFetch(`/r/${sub}/top.json?limit=100&t=${timeFilter}`);
  if (!res.ok) {
    throw new Error(`Reddit returned ${res.status} for r/${sub}`);
  }
  const data = await res.json();
  return (data?.data?.children || [])
    .map(c => c.data)
    .filter(p => p.score >= minUpvotes && p.num_comments >= minComments);
}

/**
 * Fetch top comments for a single post.
 * Returns array of comment body strings (truncated to 200 chars).
 */
async function fetchComments(sub, postId) {
  const res = await redditFetch(`/r/${sub}/comments/${postId}.json?sort=top&limit=10`);
  if (!res.ok) return [];
  const data = await res.json();
  const commentListing = data[1]?.data?.children || [];
  return commentListing
    .filter(c => c.kind === 't1' && c.data?.body)
    .map(c => c.data.body.substring(0, 200))
    .slice(0, 10);
}

/**
 * Collect posts from all subreddits with rate limiting.
 * Returns flat array of normalized post objects.
 */
async function collectPosts(subreddits, { windowDays, minUpvotes, minComments }) {
  const timeFilter = windowToTimeFilter(windowDays);
  const allPosts = [];

  for (const sub of subreddits) {
    console.log(`[reddit] fetching r/${sub} (top/${timeFilter})...`);
    try {
      const posts = await fetchSubreddit(sub, { timeFilter, minUpvotes, minComments });
      console.log(`[reddit]   r/${sub}: ${posts.length} posts passed filters`);

      for (const post of posts) {
        await sleep(DELAY_MS);
        const topComments = await fetchComments(sub, post.id);
        allPosts.push({
          title: post.title,
          body: (post.selftext || '').substring(0, 500),
          upvotes: post.score,
          comment_count: post.num_comments,
          subreddit: sub,
          created_utc: post.created_utc,
          permalink: `https://reddit.com${post.permalink}`,
          top_comments: topComments,
        });
      }
    } catch (err) {
      console.error(`[reddit] error fetching r/${sub}: ${err.message}`);
    }
    await sleep(DELAY_MS);
  }

  console.log(`[reddit] total posts collected: ${allPosts.length}`);
  return allPosts;
}

module.exports = { collectPosts };
