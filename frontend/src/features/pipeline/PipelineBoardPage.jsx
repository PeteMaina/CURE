import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Grid,
  Chip,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Alert,
  CircularProgress,
  IconButton,
  Stack,
  Tooltip,
} from '@mui/material';
import ArrowForwardOutlined from '@mui/icons-material/ArrowForwardOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import HighlightOffOutlined from '@mui/icons-material/HighlightOffOutlined';
import HistoryOutlined from '@mui/icons-material/HistoryOutlined';
import TransformOutlined from '@mui/icons-material/TransformOutlined';
import { pipelineApi, coreApi } from '../../services/api';
import { useSession } from '../../app/SessionContext';
import {
  getStageExpectedAmount,
  getWinRateDisplay,
  isValidPipelineSummary,
} from './pipelineMetrics.mjs';

const STAGES = [
  { key: 'Qualification', label: 'Qualification', probability: 10, color: '#2c6f96' },
  { key: 'Discovery', label: 'Discovery', probability: 25, color: '#087e8b' },
  { key: 'Proposal', label: 'Proposal', probability: 50, color: '#447f78' },
  { key: 'Negotiation', label: 'Negotiation', probability: 75, color: '#a86412' },
  { key: 'ClosedWon', label: 'Closed Won', probability: 100, color: '#287451' },
  { key: 'ClosedLost', label: 'Closed Lost', probability: 0, color: '#b33c38' },
];

const WIN_REASONS = [
  { value: 'BEST_VALUE', label: 'Best value' },
  { value: 'PRODUCT_CAPABILITIES', label: 'Product fit' },
  { value: 'RELATIONSHIP_TRUST', label: 'Strong relationship' },
  { value: 'EXECUTIVE_SPONSOR', label: 'Support from a senior leader' },
  { value: 'PRICING_DISCOUNT', label: 'Better price' },
];

const LOSS_REASONS = [
  { value: 'COMPETITOR_SELECTED', label: 'Chose a competitor' },
  { value: 'BUDGET_CANCELLED', label: 'Budget changed' },
  { value: 'PRICE_TOO_HIGH', label: 'Price was too high' },
  { value: 'DECISION_MAKER_UNAVAILABLE', label: 'No decision maker' },
  { value: 'TIMING_POSTPONED', label: 'Decision delayed' },
  { value: 'GHOSTED_NO_RESPONSE', label: 'No reply' },
];

export default function PipelineBoardPage() {
  const queryClient = useQueryClient();
  const { can } = useSession();
  const canWrite = can('SalesWrite');
  const [selectedOpp, setSelectedOpp] = useState(null);
  const [transitionDialog, setTransitionDialog] = useState(false);
  const [targetStage, setTargetStage] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [competitorName, setCompetitorName] = useState('');
  const [notes, setNotes] = useState('');
  const [historyDialog, setHistoryDialog] = useState(false);
  const [historyOpp, setHistoryOpp] = useState(null);
  const [convertDialog, setConvertDialog] = useState(false);
  const [selectedLead, setSelectedLead] = useState(null);
  const [customerType, setCustomerType] = useState('Business');
  const createOppOnConvert = true;
  const [opportunityAmount, setOpportunityAmount] = useState('');
  const [formError, setFormError] = useState(null);

  // Queries
  const summaryQuery = useQuery({
    queryKey: ['pipeline', 'summary'],
    queryFn: pipelineApi.summary,
    staleTime: 10_000,
  });

  const oppsQuery = useQuery({
    queryKey: ['opportunities'],
    queryFn: () => coreApi.list('opportunities', 'pageSize=100'),
    staleTime: 10_000,
  });

  const leadsQuery = useQuery({
    queryKey: ['leads'],
    queryFn: () => coreApi.list('leads', 'pageSize=50'),
    staleTime: 10_000,
  });

  const historyQuery = useQuery({
    queryKey: ['pipeline', 'history', historyOpp?.id],
    queryFn: () => pipelineApi.history(historyOpp.id),
    enabled: Boolean(historyOpp?.id),
  });

  // Mutations
  const transitionMutation = useMutation({
    mutationFn: ({ id, payload }) => pipelineApi.transition(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pipeline', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      setTransitionDialog(false);
      resetTransitionForm();
    },
    onError: (err) => {
      setFormError(err.message || 'Stage transition failed.');
    },
  });

  const convertLeadMutation = useMutation({
    mutationFn: ({ id, payload }) => pipelineApi.convertLead(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      queryClient.invalidateQueries({ queryKey: ['pipeline', 'summary'] });
      setConvertDialog(false);
      setSelectedLead(null);
    },
    onError: (err) => {
      setFormError(err.message || 'Lead conversion failed.');
    },
  });

  const resetTransitionForm = () => {
    setSelectedOpp(null);
    setTargetStage('');
    setCloseReason('');
    setCompetitorName('');
    setNotes('');
    setFormError(null);
  };

  const handleOpenTransition = (opp, stage) => {
    setSelectedOpp(opp);
    setTargetStage(stage || '');
    setCloseReason('');
    setCompetitorName('');
    setNotes('');
    setFormError(null);
    setTransitionDialog(true);
  };

  const handleConfirmTransition = () => {
    if (!targetStage) {
      setFormError('Choose a stage.');
      return;
    }
    if ((targetStage === 'ClosedWon' || targetStage === 'ClosedLost') && !closeReason) {
      setFormError('Choose why this deal was won or lost.');
      return;
    }
    transitionMutation.mutate({
      id: selectedOpp.id,
      payload: {
        targetStage,
        closeReason: closeReason || null,
        competitorName: competitorName || null,
        notes: notes || null,
        expectedVersion: selectedOpp.version,
      },
    });
  };

  const handleConvertLead = () => {
    if (!selectedLead) return;
    if (createOppOnConvert && (opportunityAmount === '' || Number(opportunityAmount) < 0)) {
      setFormError('Enter the deal value before converting this lead.');
      return;
    }
    convertLeadMutation.mutate({
      id: selectedLead.id,
      payload: {
        customerType,
        createOpportunity: createOppOnConvert,
        opportunityName: `${selectedLead.companyName || selectedLead.lastName} - Qualified Deal`,
        opportunityAmount: createOppOnConvert ? Number(opportunityAmount) : null,
        currency: 'USD',
      },
    });
  };

  const summaryData = summaryQuery.data?.data;
  const summaryAvailable =
    !summaryQuery.isError && isValidPipelineSummary(summaryData);
  const summary = summaryAvailable ? summaryData : null;
  const opportunities = getCollectionItems(oppsQuery.data);
  const leads = getCollectionItems(leadsQuery.data);
  const opportunitiesAvailable =
    !oppsQuery.isError &&
    opportunities !== null &&
    opportunities.every(isValidOpportunity);
  const leadsAvailable =
    !leadsQuery.isError && leads !== null && leads.every(isValidLead);
  const convertibleLeads = (leads || []).filter((lead) => lead.status !== 'CONVERTED');
  const summaryUnavailable =
    summaryQuery.isError || (!summaryQuery.isLoading && !summaryAvailable);
  const leadsUnavailable =
    leadsQuery.isError || (!leadsQuery.isLoading && !leadsAvailable);
  const winRate = summaryQuery.isLoading
    ? { value: '—', description: 'Loading win rate...' }
    : getWinRateDisplay(summary);

  const oppsByStage = STAGES.reduce((acc, stage) => {
    acc[stage.key] = (opportunities || []).filter((o) =>
      o.stage?.toUpperCase() === stage.key.toUpperCase()
    );
    return acc;
  }, {});

  const formatMoney = (val) => val === null || val === undefined
    ? '—'
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);

  const retrySummaryAndLeads = () => {
    if (summaryUnavailable) void summaryQuery.refetch();
    if (leadsUnavailable) void leadsQuery.refetch();
  };

  return (
    <Box className="page pipeline-page">
      {/* Header & KPI Summary */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <div>
          <Typography variant="h4" fontWeight={700} gutterBottom>
            Revenue pipeline
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Track deals, see their expected value, and turn ready leads into customers.
          </Typography>
        </div>
        {canWrite && <Button
          variant="contained"
          color="primary"
          startIcon={<TransformOutlined />}
          onClick={() => { setFormError(null); setConvertDialog(true); }}
        >
          Convert lead
        </Button>}
      </Box>

      {(summaryUnavailable || leadsUnavailable) && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={retrySummaryAndLeads}
              disabled={summaryQuery.isFetching || leadsQuery.isFetching}
            >
              Try again
            </Button>
          }
        >
          Some pipeline details couldn't be loaded.
        </Alert>
      )}

      {/* KPI Summary Cards */}
      <Grid container spacing={2} sx={{ mb: 4 }}>
        <Grid item xs={6} sm={6} md={3}>
          <Card variant="outlined">
            <CardContent sx={{ py: 1.5 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={600} textTransform="uppercase">
                Open pipeline
              </Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
                {formatMoney(summary?.totalPipelineAmount)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {summary
                  ? `${summary.totalOpenDeals} ${summary.totalOpenDeals === 1 ? 'open deal' : 'open deals'}`
                  : 'Deal totals unavailable'}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={6} sm={6} md={3}>
          <Card variant="outlined">
            <CardContent sx={{ py: 1.5 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={600} textTransform="uppercase">
                Expected revenue
              </Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
                {formatMoney(summary?.totalWeightedAmount)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Based on each deal's chance of closing
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={6} sm={6} md={3}>
          <Card variant="outlined">
            <CardContent sx={{ py: 1.5 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={600} textTransform="uppercase">
                Win rate
              </Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
                {winRate.value}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {winRate.description}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={6} sm={6} md={3}>
          <Card variant="outlined">
            <CardContent sx={{ py: 1.5 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={600} textTransform="uppercase">
                Ready leads
              </Typography>
              <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>
                {leadsAvailable ? convertibleLeads.length : '—'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Can become customers now
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Kanban Board Swimlanes */}
      {oppsQuery.isLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 8 }}>
          <CircularProgress />
        </Box>
      ) : !opportunitiesAvailable ? (
        <Box className="state-panel error-state" role="alert">
          <Typography variant="h6">We couldn't load the deals</Typography>
          <Typography variant="body2">Try again to see the pipeline.</Typography>
          <Button
            variant="outlined"
            onClick={() => void oppsQuery.refetch()}
            disabled={oppsQuery.isFetching}
          >
            Try again
          </Button>
        </Box>
      ) : (
        <Box className="pipeline-scroll" sx={{ overflowX: 'auto', pb: 1, width: '100%', minWidth: 0 }} tabIndex={0} aria-label="Pipeline stages, scroll horizontally for more stages">
        <Box className="pipeline-board">
          {STAGES.map((stage) => {
            const opps = oppsByStage[stage.key] || [];
            const colAmount = opps.reduce((sum, o) => sum + Number(o.amount || 0), 0);
            const colWeighted = getStageExpectedAmount(opps, stage.probability);

            return (
              <Box key={stage.key} sx={{ width: 238 }}>
                <Box
                  className="pipeline-stage-surface"
                  sx={{
                    backgroundColor: 'rgba(0,0,0,0.02)',
                    borderRadius: 2,
                    p: 1.5,
                    border: '1px solid #d7e1e6',
                    minHeight: { xs: 310, md: 420 },
                  }}
                >
                  {/* Column Header */}
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {stage.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {opps.length} {opps.length === 1 ? 'deal' : 'deals'} • {formatMoney(colAmount)}
                    </Typography>
                    {opps.length > 0 && stage.probability > 0 && stage.probability < 100 && (
                      <Typography variant="caption" display="block" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                        Expected: {formatMoney(colWeighted)}
                      </Typography>
                    )}
                  </Box>

                  {/* Deal Cards */}
                  <Stack spacing={1.5}>
                    {opps.map((opp) => (
                      <Card
                        key={opp.id}
                        variant="outlined"
                        sx={{
                          boxShadow: 'none',
                          '&:hover': { borderColor: '#9db4be', backgroundColor: '#fbfcfd' },
                        }}
                      >
                        <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 0.5 }}>
                            <Typography variant="caption" color="text.secondary" fontFamily="monospace">
                              {opp.opportunityNumber || 'OPP'}
                            </Typography>
                            <Chip
                              label={`${opp.probability ?? stage.probability}%`}
                              size="small"
                              sx={{ height: 20, fontSize: '0.65rem' }}
                            />
                          </Box>

                          <Typography variant="body2" fontWeight={600} noWrap title={opp.name}>
                            {opp.name}
                          </Typography>

                          <Typography variant="subtitle2" color="primary" fontWeight={700} sx={{ mt: 1 }}>
                            {formatMoney(opp.amount)}
                          </Typography>

                          {opp.expectedCloseDate && (
                            <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 0.5 }}>
                              Close: {opp.expectedCloseDate}
                            </Typography>
                          )}

                          {/* Quick Action Buttons */}
                          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.5, mt: 1.5 }}>
                            <Tooltip title="View deal history">
                              <IconButton
                                size="small"
                                onClick={() => { setHistoryOpp(opp); setHistoryDialog(true); }}
                              >
                                <HistoryOutlined fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            {canWrite && stage.key !== 'ClosedWon' && stage.key !== 'ClosedLost' && (
                              <Button
                                size="small"
                                variant="outlined"
                                endIcon={<ArrowForwardOutlined fontSize="small" />}
                                onClick={() => handleOpenTransition(opp)}
                                sx={{ py: 0.2, px: 1, fontSize: '0.75rem' }}
                              >
                                Advance
                              </Button>
                            )}
                          </Box>
                        </CardContent>
                      </Card>
                    ))}
                    {opps.length === 0 && (
                      <Box sx={{ textAlign: 'center', py: 4, color: 'text.disabled' }}>
                        <Typography variant="caption">No deals yet</Typography>
                      </Box>
                    )}
                  </Stack>
                </Box>
              </Box>
            );
          })}
        </Box>
        </Box>
      )}

      {/* Transition Modal Dialog */}
      <Dialog open={transitionDialog} onClose={resetTransitionForm} maxWidth="sm" fullWidth>
        <DialogTitle>Move deal to another stage</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 1 }}>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Deal: <strong>{selectedOpp?.name}</strong> ({selectedOpp?.opportunityNumber})
            </Typography>

            <TextField
              select
              fullWidth
              label="New stage"
              value={targetStage}
              onChange={(e) => setTargetStage(e.target.value)}
              sx={{ mb: 2 }}
            >
              {STAGES.map((s) => (
                <MenuItem key={s.key} value={s.key}>
                  {s.label} ({s.probability}%)
                </MenuItem>
              ))}
            </TextField>

            {targetStage === 'ClosedWon' && (
              <TextField
                select
                fullWidth
                required
                label="Why was this deal won?"
                value={closeReason}
                onChange={(e) => setCloseReason(e.target.value)}
                sx={{ mb: 2 }}
              >
                {WIN_REASONS.map((r) => (
                  <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>
                ))}
              </TextField>
            )}

            {targetStage === 'ClosedLost' && (
              <>
                <TextField
                  select
                  fullWidth
                  required
                  label="Why was this deal lost?"
                  value={closeReason}
                  onChange={(e) => setCloseReason(e.target.value)}
                  sx={{ mb: 2 }}
                >
                  {LOSS_REASONS.map((r) => (
                    <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>
                  ))}
                </TextField>
                <TextField
                  fullWidth
                  label="Competitor (optional)"
                  value={competitorName}
                  onChange={(e) => setCompetitorName(e.target.value)}
                  sx={{ mb: 2 }}
                />
              </>
            )}

            <TextField
              fullWidth
              multiline
              rows={3}
              label="Notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={resetTransitionForm} disabled={transitionMutation.isPending}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleConfirmTransition}
            disabled={transitionMutation.isPending}
          >
            {transitionMutation.isPending ? 'Saving...' : 'Move deal'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Stage History Dialog */}
      <Dialog open={historyDialog} onClose={() => setHistoryDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Deal history</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Recorded stage changes for <strong>{historyOpp?.name}</strong>
          </Typography>
          {historyQuery.isLoading ? (
            <CircularProgress />
          ) : (
            <Stack spacing={1}>
              {historyQuery.data?.data?.map((entry) => (
                <Card key={entry.id} variant="outlined" sx={{ p: 1.5 }}>
                  <Typography variant="subtitle2" fontWeight={600}>
                    {entry.fromStage || 'Initiated'} → {entry.toStage}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatMoney(entry.amount)} • {new Date(entry.changedAt).toLocaleString()}
                  </Typography>
                  {entry.closeReason && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      Reason: <em>{entry.closeReason}</em>
                    </Typography>
                  )}
                  {entry.notes && (
                    <Typography variant="caption" display="block" color="text.secondary">
                      Notes: {entry.notes}
                    </Typography>
                  )}
                </Card>
              ))}
              {(!historyQuery.data?.data || historyQuery.data.data.length === 0) && (
                <Typography variant="body2" color="text.secondary">No changes recorded yet.</Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryDialog(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Convert Lead Dialog */}
      <Dialog open={convertDialog} onClose={() => setConvertDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Convert lead</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 1 }}>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              This creates a customer, a main contact, and a deal together.
            </Typography>

            <TextField
              select
              fullWidth
              required
              label="Lead"
              value={selectedLead ? selectedLead.id : ''}
              onChange={(e) => {
                const lead = convertibleLeads.find((l) => l.id === e.target.value);
                setSelectedLead(lead || null);
                setOpportunityAmount(lead?.estimatedValue ?? '');
              }}
              sx={{ mb: 2 }}
            >
              {convertibleLeads.map((lead) => (
                <MenuItem key={lead.id} value={lead.id}>
                  {lead.companyName || `${lead.firstName} ${lead.lastName}`} ({lead.leadNumber}) - {lead.status}
                </MenuItem>
              ))}
              {!leadsAvailable && (
                <MenuItem disabled value="">Leads couldn't be loaded</MenuItem>
              )}
              {leadsAvailable && convertibleLeads.length === 0 && (
                <MenuItem disabled value="">No leads ready to convert</MenuItem>
              )}
            </TextField>

            <TextField
              select
              fullWidth
              label="Customer type"
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value)}
              sx={{ mb: 2 }}
            >
              <MenuItem value="Business">Business</MenuItem>
              <MenuItem value="Individual">Individual</MenuItem>
              <MenuItem value="Enterprise">Enterprise</MenuItem>
            </TextField>

            <TextField
              fullWidth
              required={createOppOnConvert}
              type="number"
              label="Deal value"
              value={opportunityAmount}
              onChange={(e) => setOpportunityAmount(e.target.value)}
              inputProps={{ min: 0, step: '0.01' }}
              helperText="Enter the deal value. CURE won't guess it."
              sx={{ mb: 2 }}
            />

            {selectedLead && (
              <Alert severity="info" sx={{ mt: 1 }}>
                Customer: <strong>{selectedLead.companyName || `${selectedLead.firstName} ${selectedLead.lastName}`}</strong>
                <br />
                Main contact: <strong>{selectedLead.firstName} {selectedLead.lastName}</strong>
                <br />
                Deal value: <strong>{opportunityAmount === '' ? 'Value needed' : formatMoney(Number(opportunityAmount))}</strong>
              </Alert>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConvertDialog(false)} disabled={convertLeadMutation.isPending}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleConvertLead}
            disabled={!selectedLead || (createOppOnConvert && opportunityAmount === '') || convertLeadMutation.isPending}
          >
            {convertLeadMutation.isPending ? 'Converting...' : 'Convert lead'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function getCollectionItems(response) {
  const data = response?.data;
  const items = Array.isArray(data) ? data : data?.items;
  return Array.isArray(items) &&
    items.every((item) => item !== null && typeof item === 'object')
    ? items
    : null;
}

function isValidOpportunity(opportunity) {
  return (
    typeof opportunity.id === 'string' &&
    typeof opportunity.name === 'string' &&
    typeof opportunity.stage === 'string' &&
    (opportunity.amount == null || Number.isFinite(opportunity.amount)) &&
    (opportunity.probability == null || Number.isFinite(opportunity.probability))
  );
}

function isValidLead(lead) {
  return (
    typeof lead.id === 'string' &&
    typeof lead.status === 'string' &&
    typeof lead.firstName === 'string' &&
    typeof lead.lastName === 'string' &&
    (lead.companyName == null || typeof lead.companyName === 'string') &&
    (lead.estimatedValue == null || Number.isFinite(lead.estimatedValue))
  );
}
