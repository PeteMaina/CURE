const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const frontendRoot = path.resolve(__dirname, '..');
const repositoryRoot = path.resolve(frontendRoot, '..');
const read = (relativePath) => fs.readFileSync(path.join(frontendRoot, relativePath), 'utf8');

test('all established application routes remain registered', () => {
  const app = read('src/app/App.jsx');
  const routes = [
    '/', '/customers', '/customers/:customerId', '/inbox', '/organizations',
    '/contacts', '/leads', '/opportunities', '/pipeline', '/activities',
    '/cases', '/saved-views',
  ];
  for (const route of routes) {
    assert.match(app, new RegExp(`path=["']${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`));
  }
  assert.match(app, /path=["']\*["']/);
});

test('frontend write policies mirror backend policy names and role membership', () => {
  const session = read('src/app/SessionContext.jsx');
  const program = fs.readFileSync(path.join(repositoryRoot, 'backend', 'CURE.Api', 'Program.cs'), 'utf8');
  for (const policy of ['CustomerWrite', 'ContactWrite', 'SalesWrite', 'ActivityWrite', 'CaseWrite']) {
    assert.match(session, new RegExp(`${policy}:`));
    assert.match(program, new RegExp(`AddPolicy\\(\\"${policy}\\"`));
  }
  assert.match(session, /CaseWrite:[\s\S]*?'Support Agent'/);
  assert.doesNotMatch(session, /CaseWrite:[^\n]*'Sales Representative'/);
  assert.doesNotMatch(session, /roles\.length === 0\) return true/);
});

test('mutation concurrency and idempotency headers remain present', () => {
  const api = read('src/services/api.js');
  assert.match(api, /Idempotency-Key/);
  assert.match(api, /If-Match/);
  assert.match(api, /expectedVersion/);
});

test('dialogs retain focus trapping, Escape close, and focus restoration', () => {
  const focus = read('src/hooks/useDialogFocus.js');
  assert.match(focus, /event\.key === 'Escape'/);
  assert.match(focus, /event\.key !== 'Tab'/);
  assert.match(focus, /previous\.focus\(\)/);
});

test('pipeline board contains horizontal scrolling instead of widening the page', () => {
  const pipeline = read('src/features/pipeline/PipelineBoardPage.jsx');
  assert.match(pipeline, /className="pipeline-scroll"/);
  assert.match(pipeline, /className="pipeline-board"/);
  assert.match(pipeline, /overflowX: 'auto'/);
  assert.doesNotMatch(pipeline, /minWidth: 1200/);
  assert.doesNotMatch(pipeline, /estimatedValue \|\| 25000/);
  assert.match(pipeline, /CURE won't guess it/);
});

test('home dashboard rejects incomplete data and offers recovery', async () => {
  const home = read('src/features/home/HomePage.jsx');
  const { isValidDashboardModel } = await import('../src/features/home/dashboardModel.mjs');
  const model = {
    counts: { customers: 0, leads: 0, opportunities: 0, openCases: 0, dueActivities: 0 },
    attentionItems: [],
    recentCustomers: [],
    recentActivities: [],
  };

  assert.equal(isValidDashboardModel(model), true);
  assert.equal(isValidDashboardModel({ ...model, counts: null }), false);
  assert.equal(isValidDashboardModel({ ...model, recentCustomers: [null] }), false);
  assert.equal(isValidDashboardModel({ ...model, userName: {} }), false);
  assert.match(home, /dashboard\.isError \|\| !isValidDashboardModel\(model\)/);
  assert.match(home, /dashboard\.refetch\(\)/);
});

test('pipeline metrics distinguish no closed deals and preserve a zero deal probability', async () => {
  const {
    getStageExpectedAmount,
    getWinRateDisplay,
    isValidPipelineSummary,
  } = await import('../src/features/pipeline/pipelineMetrics.mjs');
  const emptySummary = {
    totalPipelineAmount: 0,
    totalWeightedAmount: 0,
    totalOpenDeals: 0,
    winRatePercentage: 0,
    stages: [
      { stage: 'Qualification', dealCount: 0 },
      { stage: 'Discovery', dealCount: 0 },
      { stage: 'Proposal', dealCount: 0 },
      { stage: 'Negotiation', dealCount: 0 },
      { stage: 'ClosedWon', dealCount: 0 },
      { stage: 'ClosedLost', dealCount: 0 },
    ],
  };
  const noClosedDeals = {
    stages: [
      { stage: 'ClosedWon', dealCount: 0 },
      { stage: 'ClosedLost', dealCount: 0 },
    ],
    winRatePercentage: 0,
  };
  const closedLosses = {
    stages: [
      { stage: 'ClosedWon', dealCount: 0 },
      { stage: 'ClosedLost', dealCount: 2 },
    ],
    winRatePercentage: 0,
  };

  assert.deepEqual(getWinRateDisplay(noClosedDeals), {
    value: '—',
    description: 'No deals have closed yet.',
  });
  assert.deepEqual(getWinRateDisplay(closedLosses), {
    value: '0%',
    description: 'Of all deals that have closed.',
  });
  assert.equal(getWinRateDisplay({ stages: [] }).value, '—');
  assert.equal(isValidPipelineSummary(emptySummary), true);
  assert.equal(isValidPipelineSummary({ ...emptySummary, stages: [] }), false);
  assert.equal(getStageExpectedAmount([{ amount: 100, probability: 0 }], 10), 0);
  assert.equal(getStageExpectedAmount([{ amount: 100 }], 25), 25);
});
