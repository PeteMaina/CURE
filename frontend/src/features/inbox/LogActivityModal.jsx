import React, { useRef, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Button, Stack, CircularProgress, Alert,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { activityApi } from '../../services/api';

const ACTIVITY_TYPES = [
  { value: 'Call',            label: 'Phone call' },
  { value: 'Email',           label: 'Email' },
  { value: 'Meeting',         label: 'Meeting' },
  { value: 'Note',            label: 'Note' },
  { value: 'Task',            label: 'Task' },
  { value: 'Demo',            label: 'Product demo' },
  { value: 'LinkedInMessage', label: 'LinkedIn message' },
  { value: 'SmsMessage',      label: 'SMS' },
];

/**
 * LogActivityModal
 *
 * Thin form wired to the versioned activities endpoint.
 * Accepts defaultType so the quick-log buttons pre-select the right type.
 */
export default function LogActivityModal({
  open,
  defaultType = 'Call',
  customerId,
  linkedOpportunityId,
  onClose,
  onLogged,
}) {
  const queryClient = useQueryClient();
  const [type, setType] = useState(defaultType);
  const [subject, setSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const idempotencyKey = useRef(null);

  // Reset form when modal opens
  React.useEffect(() => {
    if (open) {
      setType(defaultType);
      setSubject('');
      setNotes('');
      setScheduledAt('');
      setErrorMsg('');
      idempotencyKey.current = null;
    }
  }, [open, defaultType]);

  const { mutate, isPending } = useMutation({
    mutationFn: ({ payload, key }) => activityApi.log(payload, key),
    onSuccess: () => {
      idempotencyKey.current = null;
      queryClient.invalidateQueries({ queryKey: ['customer-timeline', customerId] });
      queryClient.invalidateQueries({ queryKey: ['home-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      onLogged?.();
    },
    onError: (err) => setErrorMsg(err?.message ?? 'Failed to log activity.'),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!subject.trim()) { setErrorMsg('Subject is required.'); return; }
    idempotencyKey.current ??= crypto.randomUUID();
    mutate({
      key: idempotencyKey.current,
      payload: {
        type,
        subject: subject.trim(),
        notes:   notes.trim() || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        linkedCustomerId:    customerId || undefined,
        linkedOpportunityId: linkedOpportunityId || undefined,
      },
    });
  };

  const edit = (setter) => (event) => {
    idempotencyKey.current = null;
    setter(event.target.value);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Log activity</DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent>
          {errorMsg && <Alert severity="error" sx={{ mb: 2 }}>{errorMsg}</Alert>}
          <Stack spacing={2}>
            <TextField
              select label="Type" value={type}
              onChange={edit(setType)}
              size="small" fullWidth>
              {ACTIVITY_TYPES.map((t) => (
                <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>
              ))}
            </TextField>
            <TextField
              label="Subject" value={subject}
              onChange={edit(setSubject)}
              size="small" fullWidth required
              placeholder={type === 'Call' ? 'e.g. Follow-up call with procurement' : 'Activity subject'} />
            <TextField
              label="Notes" value={notes}
              onChange={edit(setNotes)}
              size="small" fullWidth multiline minRows={3}
              placeholder="Optional notes…" />
            <TextField
              label="Schedule date and time"
              type="datetime-local"
              value={scheduledAt}
              onChange={edit(setScheduledAt)}
              size="small"
              fullWidth
              InputLabelProps={{ shrink: true }}
              helperText="Optional. Scheduled activities appear in the work queue when due."
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={isPending}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={isPending}
            startIcon={isPending ? <CircularProgress size={16} /> : null}>
            Log
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
