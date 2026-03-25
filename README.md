# Signal

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Signal is an on-demand market intelligence scanner. Point it at a topic and it scrapes Reddit for friction signals — complaints, workarounds, unmet needs — then clusters and ranks them into actionable product opportunities. The output is a scored report delivered to Notion or a local JSON file.

## Prerequisites

- Node.js >= 18
- A Reddit account (for API access)
- An [Anthropic API key](https://console.anthropic.com/)
- A [Notion API key](https://www.notion.so/my-integrations) and a parent page ID (for Notion output)

## Installation

```bash
npm install
```

To install globally as a CLI:

```bash
npm install -g .
```

## Configuration

Copy `.env.example` to `.env` and fill in your keys:

```
ANTHROPIC_API_KEY=sk-ant-...
NOTION_API_KEY=ntn_...
NOTION_PARENT_PAGE_ID=...
```

## Usage

```bash
# Scan default subreddits
signal --window=90 --min-upvotes=25 --min-comments=10

# Scan a specific topic
signal --topics=homebrewing --window=60 --min-upvotes=10 --min-comments=5

# Scan multiple topics, output to JSON
signal --topics=solar,batteries --output=json
```

## How It Works

Signal runs a three-pass pipeline powered by Claude:

1. **Extract** — Scans collected Reddit posts and pulls out individual friction signals: complaints, workarounds, wishes, and unmet needs.
2. **Cluster** — Groups related signals into coherent themes, deduplicating and merging near-duplicates into opportunity clusters.
3. **Score** — Ranks each cluster by market potential, considering signal frequency, emotional intensity, and feasibility.

The result is a prioritized list of product opportunities backed by real user evidence.

## License

MIT — see [LICENSE](LICENSE) for details.
