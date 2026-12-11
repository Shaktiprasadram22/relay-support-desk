import { Component, inject, signal, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject,
  combineLatest,
  switchMap,
  tap,
  catchError,
  of,
  firstValueFrom,
} from 'rxjs';
import { Api } from './api';
import { Icon } from './icon';
import { Notifications } from './notifications';
import {
  TicketDetail,
  TicketUpdate,
  agents,
  statuses,
  initials,
  relativeTime,
  statusLabel,
} from './models';
@Component({
  imports: [FormsModule, DatePipe, RouterLink, Icon],
  template: `
    <section class="page detail-page">
      <a routerLink="/inbox" class="back-link"><r-icon name="arrow" />Back to inbox</a>
      @if (loading() && !detail()) {
        <div class="detail-loading" role="status">Loading the conversation…</div>
      }
      @if (error()) {
        <div class="inline-error" role="alert">
          <r-icon name="info" /><span>{{ error() }}</span
          ><button class="btn" (click)="reload()">Reload latest</button>
        </div>
      }
      @if (detail(); as d) {
        <div class="detail-title">
          <div class="detail-kicker">
            <span class="mono">{{ d.ticket.id }}</span
            ><span [class]="'status ' + d.ticket.status"
              ><span class="status-dot"></span>{{ statusLabel(d.ticket.status) }}</span
            >
          </div>
          <div class="page-heading">
            <h1>{{ d.ticket.title }}</h1>
            <button
              class="btn"
              [disabled]="busy() || api.session()?.role === 'viewer'"
              (click)="resolve()"
            >
              <r-icon [name]="d.ticket.status === 'resolved' ? 'refresh' : 'check'" />{{
                d.ticket.status === 'resolved' ? 'Reopen ticket' : 'Mark resolved'
              }}
            </button>
          </div>
          <p class="page-subtitle">
            Started by {{ d.ticket.requesterName }} ·
            {{ d.ticket.createdAt | date: 'MMM d, y, h:mm a' }}
          </p>
        </div>
        <div class="detail-layout">
          <div class="conversation-panel">
            <nav class="view-tabs detail-tabs" aria-label="Ticket views">
              <button
                [class.selected]="tab() === 'conversation'"
                [attr.aria-pressed]="tab() === 'conversation'"
                (click)="tab.set('conversation')"
              >
                Conversation <span class="tab-counter">{{ d.replies.length + 1 }}</span></button
              ><button
                [class.selected]="tab() === 'history'"
                [attr.aria-pressed]="tab() === 'history'"
                (click)="tab.set('history')"
              >
                History
              </button>
            </nav>
            @if (tab() === 'conversation') {
              <article class="message">
                <div class="message-top">
                  <span class="requester-avatar">{{ initials(d.ticket.requesterName) }}</span>
                  <div>
                    <strong>{{ d.ticket.requesterName }}</strong
                    ><span class="message-email">{{ d.ticket.requesterEmail }}</span>
                  </div>
                  <time [attr.datetime]="d.ticket.createdAt">{{
                    d.ticket.createdAt | date: 'MMM d, h:mm a'
                  }}</time>
                </div>
                <p class="message-body">{{ d.ticket.description }}</p>
              </article>
              @for (reply of d.replies; track reply.id) {
                <article class="message" [class.internal-note]="reply.internal">
                  <div class="message-top">
                    <span class="avatar green">{{ initials(reply.author) }}</span>
                    <div>
                      <strong>{{ reply.author }}</strong
                      ><span class="message-email">{{
                        reply.internal ? 'Internal note · team only' : 'Support team'
                      }}</span>
                    </div>
                    <time [attr.datetime]="reply.createdAt">{{
                      reply.createdAt | date: 'MMM d, h:mm a'
                    }}</time>
                  </div>
                  <p class="message-body">{{ reply.body }}</p>
                </article>
              }
              @if (api.session()?.role === 'viewer') {
                <div class="viewer-notice">
                  <r-icon name="lock" />You’re viewing with read-only access.
                </div>
              } @else {
                <form class="reply-editor" (ngSubmit)="sendReply()">
                  <div class="reply-editor-top">
                    <r-icon [name]="internal ? 'lock' : 'message'" /><label
                      for="reply-kind"
                      class="sr-only"
                      >Reply type</label
                    ><select id="reply-kind" name="kind" [(ngModel)]="internal">
                      <option [ngValue]="false">Reply to conversation</option>
                      <option [ngValue]="true">Internal note</option></select
                    ><span class="muted">{{
                      internal
                        ? 'Only your team can see this'
                        : 'Recorded in this demo conversation'
                    }}</span>
                  </div>
                  <label for="reply-body" class="sr-only">Your message</label
                  ><textarea
                    id="reply-body"
                    name="reply"
                    [(ngModel)]="replyBody"
                    rows="5"
                    required
                    maxlength="8000"
                    placeholder="Write a thoughtful response…"
                  ></textarea>
                  <div class="reply-editor-footer">
                    <span class="muted">Plain text. Clear communication.</span
                    ><button
                      type="submit"
                      class="btn primary"
                      [disabled]="busy() || !replyBody.trim()"
                    >
                      {{ busy() ? 'Saving…' : internal ? 'Add note' : 'Send reply'
                      }}<r-icon name="chevron" />
                    </button>
                  </div>
                </form>
              }
            } @else {
              <ol class="history-list">
                @for (event of d.activity; track event.id) {
                  <li>
                    <span class="history-dot"></span>
                    <div>
                      <p>
                        <strong>{{ event.actor }}</strong> {{ event.action }}
                      </p>
                      <time [attr.datetime]="event.createdAt">{{
                        event.createdAt | date: 'MMM d, y, h:mm a'
                      }}</time>
                    </div>
                  </li>
                } @empty {
                  <li>No activity has been recorded yet.</li>
                }
              </ol>
            }
          </div>
          <aside class="properties-panel" aria-label="Ticket properties">
            <h2>Ticket details</h2>
            <form #form="ngForm" (ngSubmit)="save()">
              <label class="form-field"
                >Status<select
                  aria-label="Status"
                  name="status"
                  [(ngModel)]="draft.status"
                  [disabled]="busy() || api.session()?.role === 'viewer'"
                >
                  @for (s of statuses; track s.value) {
                    <option [value]="s.value">{{ s.label }}</option>
                  }
                </select></label
              ><label class="form-field"
                >Priority<select
                  aria-label="Priority"
                  name="priority"
                  [(ngModel)]="draft.priority"
                  [disabled]="busy() || api.session()?.role === 'viewer'"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select></label
              ><label class="form-field"
                >Assignee<select
                  aria-label="Assignee"
                  name="assignee"
                  [(ngModel)]="draft.assigneeId"
                  [disabled]="busy() || api.session()?.role === 'viewer'"
                >
                  <option [ngValue]="null">Unassigned</option>
                  @for (a of agents; track a.id) {
                    <option [value]="a.id">{{ a.name }}</option>
                  }
                </select></label
              ><button
                class="btn full"
                type="submit"
                [disabled]="busy() || !changed() || api.session()?.role === 'viewer'"
              >
                {{ busy() ? 'Saving…' : 'Save changes' }}
              </button>
            </form>
            <div class="property-divider"></div>
            <dl class="ticket-facts">
              <dt>Category</dt>
              <dd>{{ d.ticket.category }}</dd>
              <dt>Response due</dt>
              <dd [class.overdue]="isOverdue()">
                <r-icon name="clock" />{{ d.ticket.dueAt | date: 'MMM d, h:mm a' }}
                @if (isOverdue()) {
                  <small>Past response target</small>
                }
              </dd>
              <dt>Last updated</dt>
              <dd>{{ relativeTime(d.ticket.updatedAt) }}</dd>
              <dt>Ticket version</dt>
              <dd class="mono">v{{ d.ticket.version }}</dd>
            </dl>
            <div class="property-note">
              <r-icon name="lock" />
              <p>Changes are version-checked and recorded in the ticket history.</p>
            </div>
          </aside>
        </div>
      }
    </section>
  `,
})
export class TicketDetails {
  api = inject(Api);
  notices = inject(Notifications);
  route = inject(ActivatedRoute);
  private refresh = new BehaviorSubject(0);
  detail = signal<TicketDetail | null>(null);
  loading = signal(true);
  busy = signal(false);
  error = signal('');
  tab = signal('conversation');
  replyBody = '';
  internal = false;
  draft: TicketUpdate = { status: 'open', priority: 'normal', assigneeId: null, version: 1 };
  agents = agents;
  statuses = statuses;
  initials = initials;
  relativeTime = relativeTime;
  statusLabel = statusLabel;
  constructor() {
    combineLatest([this.route.paramMap, toObservable(this.api.session), this.refresh])
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set('');
        }),
        switchMap(([params]) =>
          this.api.detail(params.get('id')!).pipe(
            catchError((e) => {
              this.error.set(this.api.error(e));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((value) => {
        this.detail.set(value);
        this.loading.set(false);
        if (value)
          this.draft = {
            status: value.ticket.status,
            priority: value.ticket.priority,
            assigneeId: value.ticket.assigneeId,
            version: value.ticket.version,
          };
      });
  }
  changed() {
    const t = this.detail()?.ticket;
    return (
      t &&
      (this.draft.status !== t.status ||
        this.draft.priority !== t.priority ||
        this.draft.assigneeId !== t.assigneeId)
    );
  }
  isOverdue() {
    const t = this.detail()?.ticket;
    return t && t.status !== 'resolved' && new Date(t.dueAt).getTime() < Date.now();
  }
  reload() {
    this.refresh.next(this.refresh.value + 1);
  }
  async save() {
    const t = this.detail()?.ticket;
    if (!t || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.update(t.id, this.draft));
      this.reload();
      this.notices.show('Ticket details updated.');
    } catch (e) {
      this.error.set(this.api.error(e));
    } finally {
      this.busy.set(false);
    }
  }
  resolve() {
    this.draft.status = this.detail()?.ticket.status === 'resolved' ? 'open' : 'resolved';
    void this.save();
  }
  async sendReply() {
    const t = this.detail()?.ticket;
    if (!t || !this.replyBody.trim() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.reply(t.id, this.replyBody.trim(), this.internal));
      this.replyBody = '';
      this.reload();
      this.notices.show(
        this.internal ? 'Internal note added.' : 'Reply added to the conversation.',
      );
    } catch (e) {
      this.error.set(this.api.error(e));
    } finally {
      this.busy.set(false);
    }
  }
}
