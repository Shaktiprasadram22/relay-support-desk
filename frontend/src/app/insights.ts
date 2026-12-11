import { Component, inject, signal, effect } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api } from './api';
import { Icon } from './icon';
import { Summary, agents } from './models';
@Component({
  imports: [DatePipe, RouterLink, Icon],
  template: ` <section class="page insights-page">
    <div class="page-heading">
      <div>
        <div class="eyebrow heading-eyebrow">THE BIGGER PICTURE</div>
        <h1>Team insights</h1>
        <p class="page-subtitle">Understand the queue. Find a better rhythm.</p>
      </div>
      <span class="period-label"><r-icon name="clock" />Current workspace</span>
    </div>
    @if (error()) {
      <div class="inline-error" role="alert">
        {{ error() }}<button class="btn" (click)="refresh()">Retry</button>
      </div>
    }
    @if (summary(); as s) {
      <div class="metrics-strip">
        <a routerLink="/inbox"
          ><span>Total conversations</span><strong>{{ s.total }}</strong
          ><small>Across this workspace</small></a
        ><a routerLink="/inbox" [queryParams]="{ status: 'open' }"
          ><span>Open tickets</span><strong>{{ s.open }}</strong
          ><small>Ready to be picked up</small></a
        ><a routerLink="/inbox" [queryParams]="{ status: 'resolved' }"
          ><span>Resolved</span><strong>{{ s.resolved }}</strong
          ><small
            >{{ s.total ? ((s.resolved * 100) / s.total).toFixed(0) : 0 }}% of all
            conversations</small
          ></a
        >
        <div>
          <span>Past response target</span><strong class="rust">{{ s.overdue }}</strong
          ><small>Unresolved and overdue</small>
        </div>
      </div>
      <div class="insight-grid">
        <section class="chart-panel">
          <div class="section-title">
            <div>
              <h2>Incoming conversations</h2>
              <p class="muted">Tickets created over the last seven days</p>
            </div>
            <span class="chart-legend"><i></i>Tickets</span>
          </div>
          @defer (on viewport) {
            <div class="bar-chart" role="img" [attr.aria-label]="chartDescription()">
              @for (day of s.byDay; track day.date) {
                <div class="bar-column">
                  <span class="bar-value">{{ day.count }}</span>
                  <div class="bar-track">
                    <div class="chart-bar" [style.height.%]="(day.count / maxDay()) * 100"></div>
                  </div>
                  <span class="bar-label">{{ day.date | date: 'EEE' : 'UTC' }}</span>
                </div>
              }
            </div>
          } @placeholder {
            <div class="chart-placeholder" aria-label="Chart loading"></div>
          }
          <p class="chart-caption">
            {{
              api.preview
                ? 'Calculated from the sample tickets in your browser.'
                : 'Calculated from tickets in your selected tenant shard.'
            }}
          </p>
        </section>
        <section class="category-panel">
          <div class="section-title">
            <div>
              <h2>By category</h2>
              <p class="muted">Where customers need help</p>
            </div>
          </div>
          <div class="category-list">
            @for (c of s.byCategory; track c.name) {
              <div class="category-item">
                <div>
                  <span>{{ c.name }}</span
                  ><strong>{{ c.count }}</strong>
                </div>
                <div class="category-track">
                  <span [style.width.%]="s.total ? (c.count / s.total) * 100 : 0"></span>
                </div>
              </div>
            }
          </div>
        </section>
      </div>
      <section class="workload-panel">
        <div class="section-title">
          <div>
            <h2>A balanced workload</h2>
            <p class="muted">Active conversations by teammate</p>
          </div>
          <a routerLink="/inbox" [queryParams]="{ assignee: 'unassigned' }" class="text-button"
            >{{ s.unassigned }} unassigned <r-icon name="chevron"
          /></a>
        </div>
        <div class="workload-grid">
          @for (a of agents; track a.id) {
            <a routerLink="/inbox" [queryParams]="{ assignee: a.id }"
              ><span [class]="'avatar ' + a.color">{{ a.initials }}</span>
              <div>
                <strong>{{ a.name }}</strong
                ><small>Support specialist</small>
              </div>
              <span class="workload-number">{{ agentCount(a.id) }}<small>active</small></span></a
            >
          }
        </div>
      </section>
    } @else if (!error()) {
      <div class="detail-loading" role="status">Gathering your workspace insights…</div>
    }
  </section>`,
})
export class Insights {
  api = inject(Api);
  summary = signal<Summary | null>(null);
  error = signal('');
  agents = agents;
  constructor() {
    effect((onCleanup) => {
      this.api.revision();
      const sub = this.api.summary().subscribe({
        next: (s) => {
          this.summary.set(s);
          this.error.set('');
        },
        error: (e) => this.error.set(this.api.error(e)),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }
  maxDay = () => Math.max(1, ...this.summary()!.byDay.map((d) => d.count));
  chartDescription = () =>
    this.summary()
      ?.byDay.map((d) => `${d.date}: ${d.count} tickets`)
      .join('; ');
  agentCount = (id: string) => this.summary()?.byAgent.find((a) => a.id === id)?.count ?? 0;
  refresh() {
    this.api.revision.update((n) => n + 1);
  }
}
