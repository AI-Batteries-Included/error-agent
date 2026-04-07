export type TicketComment = {
  author: string;
  body: string;
  createdAt: string;
};

export type Ticket = {
  id: string;
  title: string;
  description: string;
  url: string;
  labels: string[];
  priority: string;
  state: string;
  assignee?: string;
  createdAt: string;
  comments: TicketComment[];
};

export enum Confidence {
  high = "high",
  low = "low",
  uncertain = "uncertain",
}

export type FixResult = {
  ticketId: string;
  diagnosis: string;
  confidence: Confidence;
  changedFiles: string[];
};

export type ClassifiedTicket = {
  ticketId: string;
  action: string;
  duplicateOf?: string;
  reason: string;
};

export type ClassificationResult = {
  tickets: ClassifiedTicket[];
};

export type ClassificationRule = {
  description: string;
  comment: string;
  label?: string;
  close?: boolean;
};

export type TicketProvider = {
  fetchOpenTickets: () => Promise<Ticket[]>;
  postComment: (ticketId: string, comment: string) => Promise<void>;
  addLabel: (ticketId: string, label: string) => Promise<void>;
  closeTicket: (ticketId: string) => Promise<void>;
};

export type SourceControlProvider = {
  clone: (dest: string) => Promise<void>;
  createBranch: (dest: string, branchName: string) => Promise<void>;
  commitAndPush: (
    dest: string,
    message: string,
    branch: string,
  ) => Promise<void>;
  openPR: (opts: {
    title: string;
    body: string;
    branch: string;
    base: string;
  }) => Promise<string>;
};

export type TicketFixStatus = {
  ticketId: string;
  title: string;
  status: "pending" | "running" | "success" | "failed";
  prUrl?: string;
  error?: string;
  confidence?: string;
};

export type AgentConfig = {
  tickets: TicketProvider;
  sourceControl: SourceControlProvider;
  repoUrl: string;
  workDir?: string;
  maxTurns?: number;
  skipClassification?: boolean;
  dryRun?: boolean;
  classificationRules?: Record<string, ClassificationRule>;
  onTicketStart?: (ticket: Ticket) => void;
  onTicketDone?: (ticket: Ticket, result: FixResult) => void;
};
