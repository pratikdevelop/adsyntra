"use client";

import { useRouter } from "next/navigation";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
  Box,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import EditNoteRoundedIcon from "@mui/icons-material/EditNoteRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";

interface CreateCampaignChoiceDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function CreateCampaignChoiceDialog({
  open,
  onClose,
}: CreateCampaignChoiceDialogProps) {
  const router = useRouter();

  const choose = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 1 }}>
        How would you like to start?
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          Start with a ready-made campaign and ad creative template, or build everything yourself.
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pb: 3 }}>
        <Stack spacing={1.5}>
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 3,
              p: 2,
              display: "flex",
              alignItems: "center",
              gap: 1.5,
            }}
          >
            <AutoAwesomeRoundedIcon color="primary" sx={{ fontSize: 28 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={800}>Use an existing template</Typography>
              <Typography variant="body2" color="text.secondary">
                Tell us briefly about your business and choose a suitable campaign template.
              </Typography>
            </Box>
            <Button variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => choose("/dashboard/campaigns/template-picker")}>
              Browse
            </Button>
          </Box>
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 3,
              p: 2,
              display: "flex",
              alignItems: "center",
              gap: 1.5,
            }}
          >
            <EditNoteRoundedIcon color="action" sx={{ fontSize: 28 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={800}>Start from scratch</Typography>
              <Typography variant="body2" color="text.secondary">
                Open the campaign builder with a blank setup.
              </Typography>
            </Box>
            <Button variant="outlined" color="inherit" endIcon={<ArrowForwardRoundedIcon />} onClick={() => choose("/dashboard/campaigns/new")}>
              Start
            </Button>
          </Box>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
