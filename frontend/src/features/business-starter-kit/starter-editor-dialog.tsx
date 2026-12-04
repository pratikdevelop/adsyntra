"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { Objective } from "@/types/campaign-creation.type";
import type {
  BusinessStarterConfiguration,
  StarterDestinationType,
} from "./business-starter-kit.types";
import {
  DESTINATION_LABELS,
  GOAL_OPTIONS,
} from "./business-starter-kit.demo";

interface StarterEditorDialogProps {
  open: boolean;
  starter: BusinessStarterConfiguration | null;
  onClose: () => void;
  onSave: (starter: BusinessStarterConfiguration) => void;
}

export default function StarterEditorDialog({
  open,
  starter,
  onClose,
  onSave,
}: StarterEditorDialogProps) {
  const [draft, setDraft] = useState<BusinessStarterConfiguration | null>(starter);

  useEffect(() => {
    setDraft(starter);
  }, [starter, open]);

  if (!draft) return null;

  const update = (patch: Partial<BusinessStarterConfiguration>) => {
    setDraft((current) => current ? { ...current, ...patch, userEdited: true } : current);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h6" fontWeight={800}>Customize starter</Typography>
        <Typography variant="body2" color="text.secondary">
          Adjust the basic direction now. Campaign-specific settings will be reviewed later.
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.25} sx={{ pt: 0.5 }}>
          <TextField
            fullWidth
            label="Starter name"
            value={draft.title}
            onChange={(event) => update({ title: event.target.value })}
            inputProps={{ maxLength: 100 }}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="What is this starter for?"
            value={draft.summary}
            onChange={(event) => update({ summary: event.target.value })}
          />
          <FormControl fullWidth size="small">
            <InputLabel id="starter-goal-label">Suggested goal</InputLabel>
            <Select
              labelId="starter-goal-label"
              label="Suggested goal"
              value={draft.goal}
              onChange={(event) => update({ goal: event.target.value as Objective })}
            >
              {GOAL_OPTIONS.map((goal) => (
                <MenuItem key={goal.value} value={goal.value}>{goal.label}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl fullWidth size="small">
            <InputLabel id="starter-provider-label">Preferred platform</InputLabel>
            <Select
              labelId="starter-provider-label"
              label="Preferred platform"
              value={draft.providers.length > 1 ? "BOTH" : (draft.providers[0] ?? "googleAds")}
              onChange={(event) => {
                const value = event.target.value;
                update({
                  providers: value === "BOTH"
                    ? ["googleAds", "metaAds"]
                    : [value as "googleAds" | "metaAds"],
                });
              }}
            >
              <MenuItem value="googleAds">Google Ads</MenuItem>
              <MenuItem value="metaAds">Meta Ads</MenuItem>
              <MenuItem value="BOTH">Google Ads + Meta Ads</MenuItem>
            </Select>
          </FormControl>
          <FormControl fullWidth size="small">
            <InputLabel id="starter-destination-label">Suggested destination</InputLabel>
            <Select
              labelId="starter-destination-label"
              label="Suggested destination"
              value={draft.destinationType}
              onChange={(event) => update({ destinationType: event.target.value as StarterDestinationType })}
            >
              {Object.entries(DESTINATION_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>{label}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            fullWidth
            label="Destination URL (optional)"
            placeholder="https://yourbusiness.com/page"
            value={draft.destinationUrl}
            onChange={(event) => update({ destinationUrl: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Primary conversion idea"
            value={draft.conversionIdea}
            onChange={(event) => update({ conversionIdea: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Customer intent"
            value={draft.intentSummary}
            onChange={(event) => update({ intentSummary: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Creative / message direction"
            value={draft.creativeDirection}
            onChange={(event) => update({ creativeDirection: event.target.value })}
          />
          <Alert severity="info">
            These are editable planning suggestions. Budget, schedule, connected accounts and provider-owned IDs are not set here.
          </Alert>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="inherit">Cancel</Button>
        <Button
          variant="contained"
          onClick={() => onSave(draft)}
          disabled={!draft.title.trim() || !draft.summary.trim()}
        >
          Save changes
        </Button>
      </DialogActions>
    </Dialog>
  );
}
