export type TicketStatus = 'open' | 'in_progress' | 'waiting' | 'resolved';
export type Priority = 'urgent' | 'high' | 'normal' | 'low';
export interface Agent {
  id: string;
  name: string;
  initials: string;
  color: string;
}
export interface Tenant {
  id: string;
  name: string;
  initials: string;
}
export interface Ticket {
  id: string;
  tenantId: string;
  title: string;
  description: string;
  requesterName: string;
  requesterEmail: string;
  category: string;
  status: TicketStatus;
  priority: Priority;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
  dueAt: string;
  version: number;
}
export interface Reply {
  id: string;
  ticketId: string;
  tenantId: string;
  author: string;
  body: string;
  internal: boolean;
  createdAt: string;
}
export interface Audit {
  id: string;
  tenantId: string;
  ticketId: string;
  actor: string;
  action: string;
  createdAt: string;
}
export interface TicketDetail {
  ticket: Ticket;
  replies: Reply[];
  activity: Audit[];
}
export interface TicketQuery {
  q: string;
  status: string;
  priority: string;
  assignee: string;
  page: number;
  pageSize: number;
  cursor?: string;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  nextCursor: string | null;
}
export interface TicketInput {
  title: string;
  description: string;
  requesterName: string;
  requesterEmail: string;
  category: string;
  priority: Priority;
  assigneeId: string | null;
}
export interface TicketUpdate {
  status: TicketStatus;
  priority: Priority;
  assigneeId: string | null;
  version: number;
}
export interface Summary {
  total: number;
  open: number;
  inProgress: number;
  waiting: number;
  resolved: number;
  unassigned: number;
  urgent: number;
  overdue: number;
  byCategory: { name: string; count: number }[];
  byDay: { date: string; count: number }[];
  byAgent: { id: string; count: number }[];
}
export interface Session {
  token: string;
  tenantId: string;
  userId: string;
  name: string;
  role: string;
}
export interface ExportJob {
  id: string;
  status: string;
  createdAt: string;
  result?: string;
  attempts: number;
}
export interface Diagnostics {
  mode: string;
  runtime: string;
  shard: string;
  database: string;
  cache: string;
  outboxPending: number;
  outboxFailed: number;
  uptimeSeconds: number;
  requests: number;
  cacheHits: number;
  cacheMisses: number;
}
export const tenants: Tenant[] = [
  { id: 'northstar', name: 'Northstar', initials: 'N' },
  { id: 'orbit', name: 'Orbit Studio', initials: 'O' },
];
export const agents: Agent[] = [
  { id: 'maya', name: 'Maya Chen', initials: 'MC', color: 'green' },
  { id: 'alex', name: 'Alex Morgan', initials: 'AM', color: 'purple' },
  { id: 'sam', name: 'Sam Rivera', initials: 'SR', color: 'orange' },
];
export const statuses = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'resolved', label: 'Resolved' },
];
export const categories = ['Account', 'Billing', 'Integrations', 'Product', 'Technical'];
export const statusLabel = (value: string) =>
  statuses.find((s) => s.value === value)?.label ?? value;
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
export function relativeTime(date: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}
