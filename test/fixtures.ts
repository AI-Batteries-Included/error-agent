import type { Ticket } from "../src/types.js";

export const makeTicket = (overrides?: Partial<Ticket>): Ticket => ({
  id: "ENG-42",
  title: "NPE in user service",
  description: "TypeError at line 10",
  url: "https://linear.app/ENG-42",
  labels: [],
  priority: "High",
  state: "In Progress",
  createdAt: "2026-03-15T00:00:00.000Z",
  comments: [],
  ...overrides,
});
