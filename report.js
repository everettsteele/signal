require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env.shared') });
// Notion output — builds the Signal Report page.

const Anthropic = require('@anthropic-ai/sdk');
const { Client } = require('@notionhq/client');

const claude = new Anthropic();
const notion = new Client({ auth: process.env.NOTION_API_KEY });

const PARENT_PAGE_ID = '3264cf98-04bf-8157-bc41-d4099cce5138';

/**
 * Generate a structured report opener via Claude.
 * Returns { summary, needs, concepts } parsed from Claude's response.
 * Falls back to raw text if parsing fails.
 */
async function generateStructuredOpener(scoredClusters) {
  const top5 = scoredClusters.slice(0, 5).map(c => [
    `Cluster: ${c.cluster_name}`,
    `Problem: ${c.problem_description}`,
    `Current solutions: ${c.current_solutions_mentioned}`,
    `App gap: ${c.app_gap_explanation || 'N/A'}`,
    `Scores — Reach: ${c.reach}, Urgency: ${c.urgency}, Gap: ${c.gap}, Buildability: ${c.buildability}, Monetization: ${c.monetization}, Total: ${c.total_score}`,
  ].join('\n')).join('\n\n');

  const response = await claude.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 2048,
    system: 'You are a market intelligence analyst writing a structured briefing for a solo founder evaluating software venture opportunities. Your output will be inserted directly into a Notion report. Write clearly and concisely. No filler. No preamble.',
    messages: [{
      role: 'user',
      content: `Given these scored opportunity clusters, write a structured report opener with exactly three sections:

Section 1 — SUMMARY (one short paragraph, 3-4 sentences): What is the dominant theme across the signals? What does the data suggest about where real unmet needs exist?

Section 2 — TOP 3 IMMEDIATE NEEDS: A numbered list of the three highest-signal problems from the clusters. For each, write: the problem name in bold, then one sentence describing the core pain and why current solutions fail.

Section 3 — PROPOSED APP CONCEPTS: For each of the three needs above (in the same order), propose a focused app concept. Format as: bold app name (invent a short working title), then 2-3 sentences describing what it does, who it serves, and why it would get traction quickly. Be specific. Do not propose generic productivity or tracking apps.

Return plain text only. Use these exact section headers: SUMMARY, TOP 3 IMMEDIATE NEEDS, PROPOSED APP CONCEPTS. Number the items in sections 2 and 3 as 1. 2. 3.

${top5}`,
    }],
  });

  const raw = response.content[0]?.text || '';

  // Parse sections by headers
  try {
    const summaryMatch = raw.match(/SUMMARY\s*\n([\s\S]*?)(?=TOP 3 IMMEDIATE NEEDS)/i);
    const needsMatch = raw.match(/TOP 3 IMMEDIATE NEEDS\s*\n([\s\S]*?)(?=PROPOSED APP CONCEPTS)/i);
    const conceptsMatch = raw.match(/PROPOSED APP CONCEPTS\s*\n([\s\S]*?)$/i);

    if (!summaryMatch || !needsMatch || !conceptsMatch) {
      throw new Error('Missing one or more section headers in Claude response');
    }

    return {
      summary: summaryMatch[1].trim(),
      needs: needsMatch[1].trim(),
      concepts: conceptsMatch[1].trim(),
      raw: null,
    };
  } catch (err) {
    console.warn(`[report] failed to parse structured opener: ${err.message}`);
    console.warn('[report] falling back to raw text');
    return { summary: null, needs: null, concepts: null, raw };
  }
}

/**
 * Build rich text helper — Notion API format.
 */
function rt(text) {
  return [{ type: 'text', text: { content: text } }];
}

function rtLink(text, url) {
  return [{ type: 'text', text: { content: text, link: { url } } }];
}

/**
 * Build and push the Notion report page.
 * Returns the page URL.
 */
async function buildReport(scoredClusters, metadata) {
  console.log('[report] generating structured opener...');
  const opener = await generateStructuredOpener(scoredClusters);

  const today = new Date().toISOString().split('T')[0];
  const title = `Signal Report — ${today} — ${metadata.window}-day window`;

  console.log('[report] creating Notion page...');

  // Build blocks array
  const blocks = [];

  // 1. Run parameters
  blocks.push({
    object: 'block', type: 'heading_2',
    heading_2: { rich_text: rt('Run Parameters') },
  });
  blocks.push({
    object: 'block', type: 'table',
    table: {
      table_width: 2,
      has_column_header: true,
      has_row_header: false,
      children: [
        { type: 'table_row', table_row: { cells: [rt('Parameter'), rt('Value')] } },
        { type: 'table_row', table_row: { cells: [rt('Date'), rt(today)] } },
        { type: 'table_row', table_row: { cells: [rt('Window'), rt(`${metadata.window} days`)] } },
        { type: 'table_row', table_row: { cells: [rt('Subreddits Scanned'), rt(String(metadata.subsCount))] } },
        { type: 'table_row', table_row: { cells: [rt('Posts Pulled'), rt(String(metadata.postCount))] } },
        { type: 'table_row', table_row: { cells: [rt('Signals Extracted'), rt(String(metadata.signalCount))] } },
        { type: 'table_row', table_row: { cells: [rt('Clusters Found'), rt(String(metadata.clusterCount))] } },
      ],
    },
  });

  // 2. Structured opener (summary, top 3 needs, proposed app concepts)
  if (opener.raw) {
    // Fallback: render raw Claude response as a single paragraph
    blocks.push({
      object: 'block', type: 'paragraph',
      paragraph: { rich_text: rt(opener.raw) },
    });
  } else {
    // Section 1: Summary paragraph (no heading, directly below run params)
    blocks.push({
      object: 'block', type: 'paragraph',
      paragraph: { rich_text: rt(opener.summary) },
    });

    // Section 2: Top 3 Immediate Needs
    blocks.push({
      object: 'block', type: 'heading_2',
      heading_2: { rich_text: rt('Top 3 Immediate Needs') },
    });
    const needLines = opener.needs.split(/\n/).filter(l => l.trim());
    for (const line of needLines) {
      // Parse "1. **Name** — description" pattern
      const match = line.match(/^\d+\.\s*\*\*(.+?)\*\*[:\s—–-]*(.+)$/);
      if (match) {
        blocks.push({
          object: 'block', type: 'numbered_list_item',
          numbered_list_item: { rich_text: [
            { type: 'text', text: { content: match[1] }, annotations: { bold: true } },
            { type: 'text', text: { content: ` — ${match[2].trim()}` } },
          ] },
        });
      } else {
        blocks.push({
          object: 'block', type: 'numbered_list_item',
          numbered_list_item: { rich_text: rt(line.replace(/^\d+\.\s*/, '')) },
        });
      }
    }

    // Section 3: Proposed App Concepts
    blocks.push({
      object: 'block', type: 'heading_2',
      heading_2: { rich_text: rt('Proposed App Concepts') },
    });
    // Split concepts by numbered items (1. 2. 3.)
    const conceptBlocks = opener.concepts.split(/(?=^\d+\.\s)/m).filter(b => b.trim());
    for (const block of conceptBlocks) {
      const lines = block.split(/\n/).filter(l => l.trim());
      if (lines.length === 0) continue;
      // First line: "1. **AppName** — description..." or similar
      const firstLine = lines[0];
      const titleMatch = firstLine.match(/^\d+\.\s*\*\*(.+?)\*\*[:\s—–-]*(.*)/);
      if (titleMatch) {
        blocks.push({
          object: 'block', type: 'numbered_list_item',
          numbered_list_item: { rich_text: [
            { type: 'text', text: { content: titleMatch[1] }, annotations: { bold: true } },
            { type: 'text', text: { content: titleMatch[2] ? ` — ${titleMatch[2].trim()}` : '' } },
          ] },
        });
      } else {
        blocks.push({
          object: 'block', type: 'numbered_list_item',
          numbered_list_item: { rich_text: rt(firstLine.replace(/^\d+\.\s*/, '')) },
        });
      }
      // Remaining lines as paragraph description
      const rest = lines.slice(1).join(' ').trim();
      if (rest) {
        blocks.push({
          object: 'block', type: 'paragraph',
          paragraph: { rich_text: rt(rest) },
        });
      }
    }
  }

  // 3. Ranked cluster table
  blocks.push({
    object: 'block', type: 'heading_2',
    heading_2: { rich_text: rt('Ranked Clusters') },
  });
  const tableRows = [
    { type: 'table_row', table_row: { cells: [rt('Cluster'), rt('Score'), rt('Verdict'), rt('Frequency'), rt('App Gap')] } },
  ];
  for (const c of scoredClusters) {
    tableRows.push({
      type: 'table_row',
      table_row: { cells: [
        rt(c.cluster_name),
        rt(String(c.total_score)),
        rt(c.verdict),
        rt(String(c.frequency)),
        rt(c.app_gap ? 'Yes' : 'No'),
      ] },
    });
  }
  blocks.push({
    object: 'block', type: 'table',
    table: { table_width: 5, has_column_header: true, has_row_header: false, children: tableRows },
  });

  // 4. Deep dives for high-signal and worth-investigating
  const deepDive = scoredClusters.filter(c => c.verdict === 'high-signal' || c.verdict === 'worth-investigating');
  if (deepDive.length > 0) {
    blocks.push({
      object: 'block', type: 'heading_2',
      heading_2: { rich_text: rt('Deep Dives') },
    });
    for (const c of deepDive) {
      blocks.push({
        object: 'block', type: 'heading_3',
        heading_3: { rich_text: rt(`${c.cluster_name} — ${c.verdict} (${c.total_score}/50)`) },
      });
      blocks.push({
        object: 'block', type: 'paragraph',
        paragraph: { rich_text: rt(`Problem: ${c.problem_description}`) },
      });
      blocks.push({
        object: 'block', type: 'paragraph',
        paragraph: { rich_text: rt(`Current solutions & why they fail: ${c.current_solutions_mentioned}`) },
      });
      blocks.push({
        object: 'block', type: 'paragraph',
        paragraph: { rich_text: rt(`App gap: ${c.app_gap_explanation || 'N/A'}`) },
      });
      // Example URLs
      if (c.example_urls && c.example_urls.length > 0) {
        blocks.push({
          object: 'block', type: 'paragraph',
          paragraph: { rich_text: rt('Example Reddit posts:') },
        });
        for (let url of c.example_urls) {
          if (url.startsWith('/r/')) url = 'https://www.reddit.com' + url;
          if (!url.startsWith('http')) continue;
          blocks.push({
            object: 'block', type: 'bulleted_list_item',
            bulleted_list_item: { rich_text: rtLink(url, url) },
          });
        }
      }
      // Score breakdown
      blocks.push({
        object: 'block', type: 'paragraph',
        paragraph: { rich_text: rt(`Scores — Reach: ${c.reach} | Urgency: ${c.urgency} | Gap: ${c.gap} | Buildability: ${c.buildability} | Monetization: ${c.monetization}`) },
      });
    }
  }

  // 5. Raw signal archive (toggle block)
  blocks.push({
    object: 'block', type: 'heading_2',
    heading_2: { rich_text: rt('Raw Signal Archive') },
  });
  // Notion toggle blocks — chunk signals to avoid block limits
  const signalLines = (metadata.signals || []).map(s =>
    `• ${s.signal_text} [${s.category_hint}] (intensity: ${s.emotional_intensity}) — ${s.source_url}`
  );
  // Split into chunks of 80 signals per toggle (Notion text limit ~2000 chars per block)
  const CHUNK_SIZE = 40;
  for (let i = 0; i < signalLines.length; i += CHUNK_SIZE) {
    const chunk = signalLines.slice(i, i + CHUNK_SIZE);
    const label = `Signals ${i + 1}–${Math.min(i + CHUNK_SIZE, signalLines.length)}`;
    blocks.push({
      object: 'block', type: 'toggle',
      toggle: {
        rich_text: rt(label),
        children: chunk.map(line => ({
          object: 'block', type: 'paragraph',
          paragraph: { rich_text: rt(line) },
        })),
      },
    });
  }

  // Create the page — Notion API limits to 100 blocks per append, so batch
  const page = await notion.pages.create({
    parent: { page_id: PARENT_PAGE_ID },
    properties: {
      title: { title: rt(title) },
    },
    children: blocks.slice(0, 100),
  });

  // Append remaining blocks in batches of 100
  for (let i = 100; i < blocks.length; i += 100) {
    const batch = blocks.slice(i, i + 100);
    await notion.blocks.children.append({ block_id: page.id, children: batch });
  }

  const pageUrl = page.url;
  console.log(`[report] Notion page created: ${pageUrl}`);
  return pageUrl;
}

module.exports = { buildReport };
