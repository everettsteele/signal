// Default subreddit list — intentionally broad and category-agnostic.
// Goal: surface any problem space with enough density, not validate a preconceived category.

// Frustration-dense subs (highest signal per post)
const FRUSTRATION_DENSE = [
  'mildlyinfuriating',
  'productivity',
  'LifeAdvice',
  'self',
  'Showerthoughts',
  'offmychest',
];

// Category subs (broad population coverage)
const CATEGORY_SUBS = [
  'personalfinance',
  'fitness',
  'loseit',
  'smallbusiness',
  'Entrepreneur',
  'freelance',
  'parenting',
  'careerguidance',
  'dating_advice',
  'ADHD',
  'solotravel',
  'homeowners',
  'internetparents',
  'HealthAnxiety',
  'povertyfinance',
];

module.exports = [...FRUSTRATION_DENSE, ...CATEGORY_SUBS];
