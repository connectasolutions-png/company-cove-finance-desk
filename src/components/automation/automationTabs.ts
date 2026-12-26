import type React from "react";
import { Bot, RefreshCw, Send, Shield, Sparkles, Users } from "lucide-react";

export type MainTab = "disparos" | "massa" | "antiban" | "templates" | "ia" | "historico";

export interface BulkRecipient {
  id: string;
  name: string;
  phoneRaw: string;
  sanitized: string | null;
  valid: boolean;
  error?: string;
  clientId?: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  detail?: string;
}

export const AUTOMATION_TABS: Array<{
  id: MainTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "disparos", label: "Disparo Individual", icon: Send },
  { id: "massa", label: "Envio em Massa", icon: Users },
  { id: "antiban", label: "Anti-Ban & Delay", icon: Shield },
  { id: "templates", label: "Régua & Templates", icon: Sparkles },
  { id: "ia", label: "Fluxo IA (5 Nós) & OpenAI", icon: Bot },
  { id: "historico", label: "Histórico", icon: RefreshCw },
];
