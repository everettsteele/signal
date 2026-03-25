#!/usr/bin/env node

// Signal v0 — CLI entry point.
// Usage: node src/signal/scan.js --window=90 --min-upvotes=25 --min-comments=10 --output=notion

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { collectPosts } = require('./reddit');
const { extractSignals } = require('./extract');
const { clusterSignals } = require('./cluster');
const { scoreClusters } = require('./score');
const { buildReport } = require('./report');
const DEFAULT_SUBS = require('./subreddits');

/**
 * Parse CLI flags from process.argv.
 */
function parseArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const match = arg.match(/^--(\w[\w-]*)=(.+)$/);
    if (match) {
      args[match[1]] = match[2];
    }
  }
  const topics = args.topics ? args.topics.split(',').map(t => t.trim()) : [];
  return {
    window: parseInt(args.window || '90', 10),
    minUpvotes: parseInt(args['min-upvotes'] || '25', 10),
    minComments: parseInt(args['min-comments'] || '10', 10),
    output: args.output || 'notion',
    subs: args.subs ? args.subs.split(',').map(s => s.trim()) : DEFAULT_SUBS,
    topics,
  };
}

async function main() {
  const opts = parseArgs();
  console.log(`\n⚡ Signal v0 — Market Intelligence Scanner`);
  console.log(`  window: ${opts.window} days`);
  console.log(`  min-upvotes: ${opts.minUpvotes}`);
  console.log(`  min-comments: ${opts.minComments}`);
  console.log(`  topics: ${opts.topics.length > 0 ? opts.topics.join(', ') : 'default list'}`);
  console.log(`  subreddits: ${opts.subs.length}`);
  console.log(`  output: ${opts.output}\n`);

  // Step 0: Topic Discovery (if --topics provided)
  let subreddits;
  if (opts.topics.length > 0) {
    console.log(`\n=== Step 0: Topic Discovery ===`);
    const { discoverSubreddits } = require('./discover');
    subreddits = await discoverSubreddits(opts.topics);
  } else {
    subreddits = opts.subs;
  }

  // Step 1: Collect posts from Reddit
  console.log('=== Step 1: Reddit Collection ===');
  const posts = await collectPosts(subreddits, {
    windowDays: opts.window,
    minUpvotes: opts.minUpvotes,
    minComments: opts.minComments,
  });
  if (posts.length === 0) {
    console.error('[signal] no posts collected — nothing to analyze. Exiting.');
    process.exit(1);
  }

  // Step 2: Pass 1 — Extract friction signals
  console.log('\n=== Step 2: Pass 1 — Signal Extraction ===');
  const signals = await extractSignals(posts);
  if (signals.length === 0) {
    console.error('[signal] no signals extracted — nothing to cluster. Exiting.');
    process.exit(1);
  }

  // Step 3: Pass 2 — Cluster signals
  console.log('\n=== Step 3: Pass 2 — Signal Clustering ===');
  const clusters = await clusterSignals(signals);
  if (clusters.length === 0) {
    console.error('[signal] no clusters found. Exiting.');
    process.exit(1);
  }

  // Step 4: Pass 3 — Score clusters
  console.log('\n=== Step 4: Pass 3 — Meridian Scoring ===');
  const scored = await scoreClusters(clusters);

  // Step 5: Output
  console.log('\n=== Step 5: Output ===');
  if (opts.output === 'notion') {
    const url = await buildReport(scored, {
      window: opts.window,
      subsCount: subreddits.length,
      postCount: posts.length,
      signalCount: signals.length,
      clusterCount: clusters.length,
      signals,
    });
    console.log(`\n✅ Signal report complete: ${url}`);
  } else {
    // File output fallback
    const fs = require('fs');
    const outPath = path.join(__dirname, 'signal-report.json');
    fs.writeFileSync(outPath, JSON.stringify({ metadata: { window: opts.window, subsCount: subreddits.length, postCount: posts.length, signalCount: signals.length, clusterCount: clusters.length }, clusters: scored, signals }, null, 2));
    console.log(`\n✅ Signal report written to ${outPath}`);
  }
}

main().catch(err => {
  console.error(`\n❌ Signal failed: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
});
