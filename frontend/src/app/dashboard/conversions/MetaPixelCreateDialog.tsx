"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { authenticatedApiRequest } from "@/lib/api";

export type CreatedMetaPixel = { id: string; name: string };

type Props = {
  open: boolean;
  onClose: () => void;
  /** Called once Meta has created the Pixel. The parent should close the dialog and refresh. */
  onCreated: (pixel: CreatedMetaPixel) => void | Promise<void>;
};

const DEFAULT_NAME = "AdSyntra Pixel";
const MAX_NAME_LENGTH = 100;

export default function MetaPixelCreateDialog({ open, onClose, onCreated }: Props) {
  const { getToken } = useAuth();
  const [name, setName] = useState(DEFAULT_NAME);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedName = name.trim();
  const nameTooLong = trimmedName.length > MAX_NAME_LENGTH;
  const canCreate = Boolean(trimmedName) && !nameTooLong && !creating;

  const handleClose = () => {
    if (creating) return;
    setError(null);
    onClose();
  };

  const handleCreate = async () => {
    if (!canCreate) return;
    setCreating(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const result = (await authenticatedApiRequest("/api/conversions/meta/pixels", token, {
        method: "POST",
        // The dialog itself is the explicit confirmation step; the server requires this flag.
        body: JSON.stringify({ name: trimmedName, confirm: true }),
      })) as { pixel?: CreatedMetaPixel };

      if (!result?.pixel?.id) throw new Error("Meta did not return a Pixel ID. Check Meta Events Manager.");
      await onCreated(result.pixel);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to create the Meta Pixel.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>Create a Meta Pixel</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            A Pixel records what people do on your website (page views, leads, purchases) so Meta can measure and
            optimise your ads, and so you can build website audiences.
          </Typography>

          <TextField
            label="Pixel name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={nameTooLong}
            helperText={nameTooLong ? `Use at most ${MAX_NAME_LENGTH} characters.` : "Shown in Meta Events Manager. You can rename it there later."}
            fullWidth
            required
            autoFocus
            disabled={creating}
          />

          <Alert severity="warning">
            Meta allows <strong>one Pixel per ad account</strong>, and creating it cannot be undone. The Pixel is
            created on your selected Meta ad account.
          </Alert>
          <Alert severity="info">
            Creating the Pixel does not start tracking by itself. After it is created, add the Pixel code to your
            website, then use &quot;Verify website&quot; on this page to check the installation.
          </Alert>

          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={handleClose} disabled={creating}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => void handleCreate()} disabled={!canCreate}>
          {creating ? "Creating…" : "Create Pixel"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
