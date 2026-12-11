import {
  Audit,
  ExportJob,
  Page,
  Reply,
  Summary,
  Ticket,
  TicketDetail,
  TicketInput,
  TicketQuery,
  TicketUpdate,
  agents,
  statusLabel,
} from './models';

interface State {
  tickets: Ticket[];
  replies: Reply[];
  activity: Audit[];
  jobs: (ExportJob & { tenantId: string })[];
  keys: Record<string, { hash: string; id: string }>;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** This adapter is deliberately browser-only. It makes no backend performance claims. */
export class DemoStore {
  private db!: IDBDatabase;
  async initialize() {
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('relay-preview-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('workspace');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(new Error('Browser storage is unavailable. Allow site storage and reload.'));
    });
    const existing = await this.read();
    if (!existing) {
      const response = await fetch('/sample-data.json');
      if (!response.ok) throw new Error('The sample workspace could not be loaded. Please reload.');
      const fixture = await response.json();
      const shift = Date.now() - new Date(fixture.generatedAt).getTime();
      const date = (value: string) => new Date(new Date(value).getTime() + shift).toISOString();
      const seed: State = {
        tickets: fixture.tickets.map((t: Ticket) => ({
          ...t,
          createdAt: date(t.createdAt),
          updatedAt: date(t.updatedAt),
          dueAt: date(t.dueAt),
        })),
        replies: fixture.replies.map((r: Reply) => ({ ...r, createdAt: date(r.createdAt) })),
        activity: fixture.activity.map((a: Audit) => ({ ...a, createdAt: date(a.createdAt) })),
        jobs: [],
        keys: {},
      };
      await this.transaction((state) => state ?? seed);
    }
  }
  private read(): Promise<State | undefined> {
    return new Promise((resolve, reject) => {
      const r = this.db.transaction('workspace').objectStore('workspace').get('state');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  private transaction(change: (state: State | undefined) => State): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('workspace', 'readwrite');
      const store = tx.objectStore('workspace');
      const request = store.get('state');
      request.onsuccess = () => {
        try {
          store.put(change(request.result), 'state');
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new ApiError('The change could not be saved.'));
    });
  }
  private find(state: State, tenant: string, id: string) {
    const ticket = state.tickets.find((t) => t.tenantId === tenant && t.id === id);
    if (!ticket) throw new ApiError('This ticket could not be found in your workspace.', 404);
    return ticket;
  }
  private audit(state: State, ticket: Ticket, action: string) {
    state.activity.unshift({
      id: crypto.randomUUID(),
      tenantId: ticket.tenantId,
      ticketId: ticket.id,
      actor: 'Maya Chen',
      action,
      createdAt: new Date().toISOString(),
    });
  }
  async list(tenant: string, query: TicketQuery): Promise<Page<Ticket>> {
    const state = (await this.read())!;
    const search = query.q.trim().toLowerCase();
    let items = state.tickets.filter(
      (t) =>
        t.tenantId === tenant &&
        (!search ||
          `${t.title} ${t.id} ${t.requesterName} ${t.requesterEmail}`
            .toLowerCase()
            .includes(search)) &&
        (!query.status || t.status === query.status) &&
        (!query.priority || t.priority === query.priority) &&
        (!query.assignee ||
          (query.assignee === 'unassigned' ? !t.assigneeId : t.assigneeId === query.assignee)),
    );
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    const total = items.length;
    const start = (query.page - 1) * query.pageSize;
    items = items.slice(start, start + query.pageSize);
    return { items, total, page: query.page, pageSize: query.pageSize, nextCursor: null };
  }
  async detail(tenant: string, id: string): Promise<TicketDetail> {
    const state = (await this.read())!;
    return {
      ticket: this.find(state, tenant, id),
      replies: state.replies.filter((r) => r.tenantId === tenant && r.ticketId === id),
      activity: state.activity.filter((a) => a.tenantId === tenant && a.ticketId === id),
    };
  }
  async create(tenant: string, input: TicketInput, key: string): Promise<Ticket> {
    input = {
      ...input,
      title: input.title.trim(),
      description: input.description.trim(),
      requesterName: input.requesterName.trim(),
      requesterEmail: input.requesterEmail.trim(),
    };
    if (
      input.title.length < 4 ||
      input.description.length < 10 ||
      !input.requesterName ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.requesterEmail)
    )
      throw new ApiError(
        'Add a subject of at least 4 characters, a description of at least 10 characters, and valid customer details.',
      );
    let result!: Ticket;
    const hash = JSON.stringify(input);
    await this.transaction((state) => {
      const s = state!;
      const prior = s.keys[`${tenant}:${key}`];
      if (prior) {
        if (prior.hash !== hash)
          throw new ApiError('This request key was already used with different content.', 409);
        result = this.find(s, tenant, prior.id);
        return s;
      }
      if (s.tickets.filter((t) => t.tenantId === tenant).length >= 1000)
        throw new ApiError(
          'The demo workspace has reached its 1,000-ticket limit. Reset sample data to continue.',
        );
      const now = new Date().toISOString();
      result = {
        ...input,
        id: `RL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        tenantId: tenant,
        status: 'open',
        version: 1,
        createdAt: now,
        updatedAt: now,
        dueAt: new Date(
          Date.now() + (input.priority === 'urgent' ? 4 : 24) * 3600000,
        ).toISOString(),
      };
      s.tickets.push(result);
      s.keys[`${tenant}:${key}`] = { hash, id: result.id };
      this.audit(s, result, 'created this ticket');
      return s;
    });
    return result;
  }
  async update(tenant: string, id: string, change: TicketUpdate): Promise<Ticket> {
    let result!: Ticket;
    await this.transaction((state) => {
      const s = state!;
      const t = this.find(s, tenant, id);
      if (t.version !== change.version)
        throw new ApiError(
          'Someone updated this ticket. Reload the latest version before saving.',
          412,
        );
      const changes: string[] = [];
      if (change.status !== t.status)
        changes.push(`changed status to ${statusLabel(change.status)}`);
      if (change.priority !== t.priority) changes.push(`set priority to ${change.priority}`);
      if (change.assigneeId !== t.assigneeId)
        changes.push(
          change.assigneeId
            ? `assigned ${agents.find((a) => a.id === change.assigneeId)?.name}`
            : 'removed the assignee',
        );
      Object.assign(t, change, { version: t.version + 1, updatedAt: new Date().toISOString() });
      this.audit(s, t, changes.join(' and ') || 'updated ticket properties');
      result = t;
      return s;
    });
    return result;
  }
  async reply(tenant: string, id: string, body: string, internal: boolean): Promise<void> {
    await this.transaction((state) => {
      const s = state!;
      const t = this.find(s, tenant, id);
      const createdAt = new Date().toISOString();
      s.replies.push({
        id: crypto.randomUUID(),
        ticketId: id,
        tenantId: tenant,
        author: 'Maya Chen',
        body,
        internal,
        createdAt,
      });
      t.version++;
      t.updatedAt = createdAt;
      this.audit(s, t, internal ? 'added an internal note' : 'replied to the conversation');
      return s;
    });
  }
  async activity(tenant: string): Promise<Audit[]> {
    return (await this.read())!.activity
      .filter((a) => a.tenantId === tenant)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100);
  }
  async summary(tenant: string): Promise<Summary> {
    const tickets = (await this.read())!.tickets.filter((t) => t.tenantId === tenant);
    return {
      total: tickets.length,
      open: tickets.filter((t) => t.status === 'open').length,
      inProgress: tickets.filter((t) => t.status === 'in_progress').length,
      waiting: tickets.filter((t) => t.status === 'waiting').length,
      resolved: tickets.filter((t) => t.status === 'resolved').length,
      unassigned: tickets.filter((t) => !t.assigneeId && t.status !== 'resolved').length,
      urgent: tickets.filter((t) => t.priority === 'urgent' && t.status !== 'resolved').length,
      overdue: tickets.filter(
        (t) => new Date(t.dueAt).getTime() < Date.now() && t.status !== 'resolved',
      ).length,
      byCategory: ['Account', 'Billing', 'Integrations', 'Product', 'Technical'].map((name) => ({
        name,
        count: tickets.filter((t) => t.category === name).length,
      })),
      byDay: Array.from({ length: 7 }, (_, i) => {
        const date = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
        return { date, count: tickets.filter((t) => t.createdAt.startsWith(date)).length };
      }),
      byAgent: agents.map((a) => ({
        id: a.id,
        count: tickets.filter((t) => t.assigneeId === a.id && t.status !== 'resolved').length,
      })),
    };
  }
  async export(tenant: string): Promise<ExportJob> {
    const state = (await this.read())!;
    const escape = (value: string) =>
      `"${(/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replaceAll('"', '""')}"`;
    const result = [
      'ID,Subject,Status,Priority,Requester,Created',
      ...state.tickets
        .filter((t) => t.tenantId === tenant)
        .map((t) =>
          [t.id, t.title, t.status, t.priority, t.requesterName, t.createdAt].map(escape).join(','),
        ),
    ].join('\r\n');
    const job = {
      id: crypto.randomUUID(),
      status: 'completed',
      createdAt: new Date().toISOString(),
      attempts: 1,
      result,
      tenantId: tenant,
    };
    await this.transaction((s) => {
      s!.jobs.push(job);
      return s!;
    });
    return job;
  }
  async job(tenant: string, id: string): Promise<ExportJob> {
    const job = (await this.read())!.jobs.find((j) => j.tenantId === tenant && j.id === id);
    if (!job) throw new ApiError('Export not found.', 404);
    return job;
  }
  async reset() {
    await new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction('workspace', 'readwrite');
      tx.objectStore('workspace').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    this.db.close();
    await this.initialize();
  }
}
