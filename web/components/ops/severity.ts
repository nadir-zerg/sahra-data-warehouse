import { AlertOctagon, AlertTriangle, CircleAlert } from "lucide-react";

/** Incident severity: status colours, always shown with an icon and a label. */
export const SEV = {
  SEV1: { color: "var(--critical)", ink: "var(--critical-ink)", icon: AlertOctagon, label: "SEV1 · critical" },
  SEV2: { color: "var(--serious)", ink: "var(--serious)", icon: AlertTriangle, label: "SEV2 · major" },
  SEV3: { color: "var(--warning)", ink: "var(--warning)", icon: CircleAlert, label: "SEV3 · minor" },
} as const;
