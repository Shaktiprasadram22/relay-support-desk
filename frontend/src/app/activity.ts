import { Component, inject, signal, effect } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api } from './api';
import { Audit, initials } from './models';
@Component({
  imports: [DatePipe, RouterLink],
  template: ` <section class="page activity-page">
    <div class="page-heading">
      <div>
        <div class="eyebrow heading-eyebrow">NOTHING LOST IN THE HANDOFF</div>
        <h1>Workspace activity</h1>
        <p class="page-subtitle">A shared history of the work moving forward.</p>
      </div>
      <span class="period-label">Latest 100 events</span>
    </div>
    @if (error()) {
      <div class="inline-error" role="alert">
        {{ error() }}<button class="btn" (click)="refresh()">Retry</button>
      </div>
    }
    <ol class="activity-feed">
      @for (event of events(); track event.id) {
        <li>
          <span class="avatar neutral">{{ initials(event.actor) }}</span>
          <div>
            <p>
              <strong>{{ event.actor }}</strong> {{ event.action }}
            </p>
            <a [routerLink]="['/tickets', event.ticketId]" class="mono">{{ event.ticketId }}</a>
          </div>
          <time [attr.datetime]="event.createdAt">{{
            event.createdAt | date: 'MMM d, h:mm a'
          }}</time>
        </li>
      } @empty {
        @if (!error()) {
          <li class="muted">
            {{
              loading()
                ? 'Loading workspace activity…'
                : 'Your workspace activity will appear here.'
            }}
          </li>
        }
      }
    </ol>
  </section>`,
})
export class Activity {
  api = inject(Api);
  events = signal<Audit[]>([]);
  error = signal('');
  loading = signal(true);
  initials = initials;
  constructor() {
    effect((onCleanup) => {
      this.api.revision();
      const sub = this.api.activity().subscribe({
        next: (events) => {
          this.events.set(events);
          this.loading.set(false);
          this.error.set('');
        },
        error: (e) => {
          this.error.set(this.api.error(e));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }
  refresh() {
    this.api.revision.update((n) => n + 1);
  }
}
