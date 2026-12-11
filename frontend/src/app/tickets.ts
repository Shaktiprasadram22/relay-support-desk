import { Component, inject, signal, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, switchMap, catchError, of, tap, firstValueFrom } from 'rxjs';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Api } from './api';
import { Icon } from './icon';
import { Search } from './search';
import { Pagination } from './pagination';
import { Notifications } from './notifications';
import {
  Page,
  Ticket,
  TicketQuery,
  agents,
  initials,
  relativeTime,
  statusLabel,
  statuses,
} from './models';
@Component({
  imports: [RouterLink, Icon, Search, Pagination],
  template: `
    <section class="page inbox-page">
      <div class="page-heading">
        <div>
          <div class="eyebrow heading-eyebrow">EVERY CONVERSATION COUNTS</div>
          <h1>
            Inbox <span class="heading-count">{{ result()?.total ?? '—' }}</span>
          </h1>
          <p class="page-subtitle">A clear view of what needs your attention.</p>
        </div>
        <button
          class="btn primary"
          [disabled]="api.session()?.role === 'viewer'"
          (click)="notices.composing.set(true)"
        >
          <r-icon name="plus" />New ticket
        </button>
      </div>
      <div class="queue-banner">
        <span class="queue-symbol"><r-icon name="inbox" /></span>
        <div>
          <strong>Your team’s shared space.</strong
          ><span> Pick up a conversation. Move things forward.</span>
        </div>
        <span class="team-avatars" aria-label="Team: Maya Chen, Alex Morgan, Sam Rivera"
          ><span class="avatar small green">MC</span><span class="avatar small purple">AM</span
          ><span class="avatar small orange">SR</span></span
        >
      </div>
      <div class="inbox-toolbar">
        <nav class="view-tabs" aria-label="Inbox views">
          @for (tab of tabs; track tab.id) {
            <button
              [class.selected]="selectedView() === tab.id"
              [attr.aria-pressed]="selectedView() === tab.id"
              (click)="setView(tab.id)"
            >
              {{ tab.label }}
            </button>
          }
        </nav>
        <button
          class="btn quiet export-button"
          [disabled]="exporting() || api.session()?.role === 'viewer'"
          (click)="exportTickets()"
        >
          <r-icon name="export" /><span>{{ exporting() ? 'Preparing…' : 'Export all' }}</span>
        </button>
      </div>
      <div class="filter-bar">
        <r-search [value]="query().q" (changed)="filter({ q: $event })" />
        <div class="filter-controls">
          <r-icon name="filter" /><label class="sr-only" for="status-filter">Status</label
          ><select
            id="status-filter"
            [value]="query().status"
            (change)="filter({ status: $any($event.target).value })"
          >
            <option value="">All statuses</option>
            @for (s of statuses; track s.value) {
              <option [value]="s.value">{{ s.label }}</option>
            }</select
          ><label class="sr-only" for="priority-filter">Priority</label
          ><select
            id="priority-filter"
            [value]="query().priority"
            (change)="filter({ priority: $any($event.target).value })"
          >
            <option value="">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
          @if (hasFilters()) {
            <button class="text-button" (click)="clear()">Clear</button>
          }
        </div>
      </div>
      @if (error()) {
        <div class="inline-error" role="alert">
          <r-icon name="info" /><span>{{ error() }}</span
          ><button class="btn" (click)="retry()">Retry</button>
        </div>
      }
      <div class="ticket-table" [attr.aria-busy]="loading()">
        <div class="table-heading" aria-hidden="true">
          <span>CONVERSATION</span><span>STATUS</span><span>PRIORITY</span><span>ASSIGNEE</span
          ><span>UPDATED</span>
        </div>
        @if (loading() && !result()) {
          @for (n of skeletons; track n) {
            <div class="ticket-skeleton"><span></span><span></span><span></span></div>
          }
          <span class="sr-only" role="status">Loading tickets</span>
        } @else if (!error() && result()?.items?.length === 0) {
          <div class="empty-state">
            <span class="empty-icon"><r-icon name="search" /></span>
            <h2>{{ hasFilters() ? 'No conversations found' : 'A fresh start' }}</h2>
            <p>
              {{
                hasFilters()
                  ? 'Try a different search or clear the filters.'
                  : 'Create your first ticket to start the conversation.'
              }}
            </p>
            <button class="btn" (click)="hasFilters() ? clear() : notices.composing.set(true)">
              {{ hasFilters() ? 'Clear filters' : 'Create a ticket' }}
            </button>
          </div>
        } @else {
          @for (ticket of result()?.items ?? []; track ticket.id) {
            <a
              class="ticket-row"
              [routerLink]="['/tickets', ticket.id]"
              [class.urgent-row]="ticket.priority === 'urgent' && ticket.status !== 'resolved'"
            >
              <div class="ticket-subject">
                <span
                  class="requester-avatar"
                  [class.tone-b]="$index % 3 === 1"
                  [class.tone-c]="$index % 3 === 2"
                  >{{ initials(ticket.requesterName) }}</span
                >
                <div class="ticket-subject-text">
                  <strong>{{ ticket.title }}</strong
                  ><span class="ticket-meta"
                    ><span class="mono">{{ ticket.id }}</span
                    ><span class="meta-dot">·</span>{{ ticket.requesterName
                    }}<span class="meta-dot">·</span>{{ ticket.category }}</span
                  >
                </div>
              </div>
              <div>
                <span [class]="'status ' + ticket.status"
                  ><span class="status-dot"></span>{{ statusLabel(ticket.status) }}</span
                >
              </div>
              <div [class]="'priority ' + ticket.priority">
                <span class="priority-bars" aria-hidden="true"><i></i><i></i><i></i></span
                >{{ ticket.priority }}
              </div>
              <div class="assignee-cell">
                @if (agent(ticket.assigneeId); as a) {
                  <span [class]="'avatar tiny ' + a.color" [title]="a.name">{{ a.initials }}</span
                  ><span class="assignee-name">{{ a.name.split(' ')[0] }}</span>
                } @else {
                  <span class="unassigned-icon"><r-icon name="user" /></span
                  ><span class="assignee-name muted">Unassigned</span>
                }
              </div>
              <time
                class="updated-cell"
                [attr.datetime]="ticket.updatedAt"
                [title]="ticket.updatedAt"
                >{{ relativeTime(ticket.updatedAt) }}<r-icon name="chevron"
              /></time>
            </a>
          }
        }
      </div>
      <r-pagination
        [page]="query().page"
        [pageSize]="query().pageSize"
        [total]="result()?.total ?? 0"
        [busy]="loading()"
        (changed)="filter({ page: $event }, false)"
      />
      <p class="inbox-footnote">
        <r-icon name="lock" />Only conversations in your selected workspace appear here.
      </p>
    </section>
  `,
})
export class Tickets {
  api = inject(Api);
  notices = inject(Notifications);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  result = signal<Page<Ticket> | null>(null);
  query = signal<TicketQuery>({
    q: '',
    status: '',
    priority: '',
    assignee: '',
    page: 1,
    pageSize: 12,
  });
  loading = signal(true);
  error = signal('');
  exporting = signal(false);
  statuses = statuses;
  initials = initials;
  relativeTime = relativeTime;
  statusLabel = statusLabel;
  skeletons = [1, 2, 3, 4, 5, 6, 7, 8];
  tabs = [
    { id: 'all', label: 'All tickets' },
    { id: 'mine', label: 'Assigned to me' },
    { id: 'unassigned', label: 'Unassigned' },
    { id: 'resolved', label: 'Resolved' },
  ];
  agent = (id: string | null) => agents.find((a) => a.id === id);
  selectedView = () =>
    this.query().assignee === 'maya'
      ? 'mine'
      : this.query().assignee === 'unassigned'
        ? 'unassigned'
        : this.query().status === 'resolved'
          ? 'resolved'
          : 'all';
  hasFilters = () =>
    !!(this.query().q || this.query().priority || this.query().status || this.query().assignee);
  constructor() {
    combineLatest([this.route.queryParamMap, toObservable(this.api.revision)])
      .pipe(
        tap(([params]) => {
          this.loading.set(true);
          this.error.set('');
          const raw = Number(params.get('page'));
          this.query.set({
            q: (params.get('q') ?? '').slice(0, 100),
            status: params.get('status') ?? '',
            priority: params.get('priority') ?? '',
            assignee: params.get('assignee') ?? '',
            page: Number.isInteger(raw) && raw > 0 ? Math.min(raw, 100) : 1,
            pageSize: 12,
          });
        }),
        switchMap(() =>
          this.api.list(this.query()).pipe(
            catchError((error) => {
              this.error.set(this.api.error(error));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((result) => {
        this.result.set(result);
        this.loading.set(false);
        if (result && result.total > 0 && result.items.length === 0 && this.query().page > 1)
          this.filter({ page: 1 }, false);
      });
  }
  filter(change: Partial<TicketQuery>, reset = true) {
    const query = { ...this.query(), ...(reset ? { page: 1 } : {}), ...change };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: Object.fromEntries(
        Object.entries(query).filter(([key, value]) => value && key !== 'pageSize'),
      ),
    });
  }
  setView(view: string) {
    this.filter({
      assignee: view === 'mine' ? 'maya' : view === 'unassigned' ? 'unassigned' : '',
      status: view === 'resolved' ? 'resolved' : '',
    });
  }
  clear() {
    void this.router.navigate(['/inbox']);
  }
  retry() {
    this.api.revision.update((n) => n + 1);
  }
  async exportTickets() {
    this.exporting.set(true);
    try {
      let job = await firstValueFrom(this.api.export());
      for (
        let attempt = 0;
        job.status !== 'completed' && job.status !== 'failed' && attempt < 30;
        attempt++
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        job = await firstValueFrom(this.api.job(job.id));
      }
      if (job.status !== 'completed' || !job.result)
        throw new Error('The export is still processing. Try again shortly.');
      const url = URL.createObjectURL(new Blob([job.result], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'relay-tickets.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.notices.show('Your workspace export is ready.');
    } catch (e) {
      this.notices.show(this.api.error(e));
    } finally {
      this.exporting.set(false);
    }
  }
}
