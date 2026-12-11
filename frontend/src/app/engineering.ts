import { Component, inject, signal, viewChild, ElementRef } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Api } from './api';
import { Icon } from './icon';
import { Notifications } from './notifications';
import { Diagnostics } from './models';
@Component({
  imports: [Icon],
  template: `
    <section class="page engineering-page">
      <div class="page-heading">
        <div>
          <div class="eyebrow heading-eyebrow">UNDER THE SURFACE</div>
          <h1>Built with intention.</h1>
          <p class="page-subtitle">Small files. Real system-design decisions. Clear tradeoffs.</p>
        </div>
        <a
          class="btn"
          href="https://github.com/Shaktiprasadram22/relay-support-desk"
          target="_blank"
          rel="noopener"
          ><r-icon name="external" />Explore the code</a
        >
      </div>
      <div class="engineering-notice">
        <r-icon name="info" />
        <div>
          <strong>{{
            api.preview
              ? 'You’re exploring the frontend preview.'
              : 'You’re connected to the .NET API.'
          }}</strong>
          <p>
            {{
              api.preview
                ? 'The Angular app runs on Cloudflare. Sample data is stored in this browser using IndexedDB. The .NET backend, PostgreSQL shards, Redis, and background worker are prepared in the repository; they are not hosted in this preview.'
                : 'Requests run through ASP.NET Core, two PostgreSQL tenant shards, and Redis. Diagnostics below are measured from this running instance.'
            }}
          </p>
        </div>
      </div>
      <section class="architecture-section">
        <div class="section-title">
          <div>
            <h2>The architecture</h2>
            <p class="muted">One application, with deliberate boundaries.</p>
          </div>
          <span class="tiny-tag">{{
            api.preview ? 'LOCAL BACKEND DESIGN' : 'CONNECTED STACK'
          }}</span>
        </div>
        <div class="architecture-flow">
          <div>
            <span class="eyebrow">CLIENT</span><strong>Angular</strong
            ><small>Lazy routes · signals · pagination</small>
          </div>
          <r-icon name="chevron" />
          <div>
            <span class="eyebrow">APPLICATION</span><strong>ASP.NET Core</strong
            ><small>Auth · limits · domain rules</small>
          </div>
          <r-icon name="chevron" />
          <div>
            <span class="eyebrow">STATE</span><strong>PostgreSQL + Redis</strong
            ><small>Tenant shards · cache · outbox</small>
          </div>
        </div>
      </section>
      <div class="technique-list">
        @for (tech of techniques; track tech.file) {
          <article>
            <span class="tech-number">{{ ($index + 1).toString().padStart(2, '0') }}</span>
            <div>
              <h3>{{ tech.title }}</h3>
              <p>{{ tech.description }}</p>
            </div>
            <a [href]="source + tech.file" target="_blank" rel="noopener" class="source-file"
              >{{ tech.file.split('/').pop() }}<r-icon name="external"
            /></a>
          </article>
        }
      </div>
      <section class="lab-panel">
        <div class="section-title">
          <div>
            <h2>Try the boundaries</h2>
            <p class="muted">Explore access controls and observe actual behavior.</p>
          </div>
          <span class="tiny-tag">INTERACTIVE</span>
        </div>
        <div class="lab-row">
          <div>
            <strong>Role-based access</strong>
            <p>Viewer access can browse, but cannot create, reply, or edit.</p>
          </div>
          <button class="btn" [disabled]="busy()" (click)="switchRole()">
            {{ api.session()?.role === 'viewer' ? 'Switch to agent' : 'Try viewer access' }}
          </button>
        </div>
        @if (api.preview) {
          <div class="lab-row">
            <div>
              <strong>A clean workspace</strong>
              <p>Restore the original sample tickets in this browser only.</p>
            </div>
            <button class="btn" (click)="resetDialog().nativeElement.showModal()">
              Reset sample data
            </button>
          </div>
        } @else {
          <div class="lab-row">
            <div>
              <strong>Runtime diagnostics</strong>
              <p>Inspect database/cache health and this instance’s counters.</p>
            </div>
            <button class="btn" [disabled]="busy()" (click)="inspect()">Refresh diagnostics</button>
          </div>
          <div class="lab-row">
            <div>
              <strong>Rate-limit probe</strong>
              <p>Send four requests to a dedicated three-per-minute test policy.</p>
            </div>
            <button class="btn" [disabled]="busy()" (click)="probe()">Run probe</button>
          </div>
        }
        @if (diagnostics(); as d) {
          <dl class="diagnostic-grid">
            <div>
              <dt>Runtime</dt>
              <dd>{{ d.runtime }}</dd>
            </div>
            <div>
              <dt>Tenant shard</dt>
              <dd>{{ d.shard }}</dd>
            </div>
            <div>
              <dt>Database / cache</dt>
              <dd>{{ d.database }} / {{ d.cache }}</dd>
            </div>
            <div>
              <dt>Cache hits / misses</dt>
              <dd>{{ d.cacheHits }} / {{ d.cacheMisses }}</dd>
            </div>
            <div>
              <dt>Outbox pending / failed</dt>
              <dd>{{ d.outboxPending }} / {{ d.outboxFailed }}</dd>
            </div>
            <div>
              <dt>Observed requests</dt>
              <dd>{{ d.requests }}</dd>
            </div>
          </dl>
        }
        @if (result()) {
          <p class="lab-result" role="status">{{ result() }}</p>
        }
      </section>
      <p class="engineering-footnote">
        Production SSO, shard rebalancing, and multi-region failover are documented extensions. Demo
        authentication is intentionally labelled. No production-scale claims are made.
      </p>
    </section>
    <dialog #reset class="confirm-dialog" aria-labelledby="reset-title">
      <h2 id="reset-title">Reset this browser’s demo?</h2>
      <p>
        Your locally created tickets, replies, and changes will be replaced with the original sample
        data.
      </p>
      <div class="dialog-actions">
        <button class="btn" (click)="resetDialog().nativeElement.close()">Keep my changes</button
        ><button class="btn primary" [disabled]="busy()" (click)="resetData()">
          Reset sample data
        </button>
      </div>
    </dialog>
  `,
})
export class Engineering {
  api = inject(Api);
  notices = inject(Notifications);
  busy = signal(false);
  result = signal('');
  diagnostics = signal<Diagnostics | null>(null);
  resetDialog = viewChild.required<ElementRef<HTMLDialogElement>>('reset');
  source = 'https://github.com/Shaktiprasadram22/relay-support-desk/blob/main/';
  techniques = [
    {
      title: 'Load only what the user needs',
      description:
        'Lazy routes, deferred charts, tracked rows, debounced search, and cancellation of stale HTTP requests keep the interface focused and responsive.',
      file: 'frontend/src/app/tickets.ts',
    },
    {
      title: 'Page at the database boundary',
      description:
        'Bounded offset pagination for numbered pages; indexed keyset pagination for sequential access. Query filters stay in the URL.',
      file: 'backend/Pagination.cs',
    },
    {
      title: 'Give every tenant a clear boundary',
      description:
        'Verified claims choose the shard. Global query filters and composite foreign keys keep records within the authenticated workspace.',
      file: 'backend/Sharding.cs',
    },
    {
      title: 'Cache without hiding stale writes',
      description:
        'Tenant revision keys, Redis TTLs, and stampede protection separate cached reads from authoritative writes. Cache failures fall back to the database.',
      file: 'backend/Caching.cs',
    },
    {
      title: 'Protect shared capacity',
      description:
        'Atomic Redis counters enforce per-user limits across replicas. A concurrency limiter bounds work in each API process.',
      file: 'backend/RateLimiting.cs',
    },
    {
      title: 'Make retries safe',
      description:
        'Idempotency keys bind creation requests to their payloads. Version tokens reject stale updates instead of overwriting another agent’s work.',
      file: 'backend/Idempotency.cs',
    },
    {
      title: 'Commit the work and the event together',
      description:
        'A transactional outbox, leased processing, exponential retries, and a dead-letter state make background work recoverable.',
      file: 'backend/Jobs.cs',
    },
    {
      title: 'Observe before optimizing',
      description:
        'Structured logs, trace IDs, request timing, health checks, and real cache counters support a measurable performance walkthrough.',
      file: 'backend/Observability.cs',
    },
  ];
  async switchRole() {
    this.busy.set(true);
    try {
      await this.api.switchWorkspace(
        this.api.session()!.tenantId,
        this.api.session()?.role === 'viewer' ? 'agent' : 'viewer',
      );
      this.notices.show(`Now exploring with ${this.api.session()?.role} access.`);
    } catch (e) {
      this.result.set(this.api.error(e));
    } finally {
      this.busy.set(false);
    }
  }
  async resetData() {
    this.busy.set(true);
    try {
      await this.api.resetDemo();
      this.resetDialog().nativeElement.close();
      this.notices.show('Original sample data restored.');
    } catch (e) {
      this.result.set(this.api.error(e));
    } finally {
      this.busy.set(false);
    }
  }
  async inspect() {
    this.busy.set(true);
    try {
      this.diagnostics.set(await firstValueFrom(this.api.diagnostics()));
      this.result.set('Diagnostics refreshed from the API.');
    } catch (e) {
      this.result.set(this.api.error(e));
    } finally {
      this.busy.set(false);
    }
  }
  async probe() {
    this.busy.set(true);
    const results: string[] = [];
    for (let i = 0; i < 4; i++) {
      try {
        await firstValueFrom(this.api.rateProbe());
        results.push('200');
      } catch (e) {
        results.push(String((e as { status?: number }).status ?? 'error'));
      }
    }
    this.result.set(
      `HTTP responses: ${results.join(' → ')}. The probe has its own shared one-minute window.`,
    );
    this.busy.set(false);
  }
}
