import { Component, inject, signal, effect } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api } from './api';
import { Icon } from './icon';
import { Notifications } from './notifications';
import { CreateTicket } from './create-ticket';
import { Summary, tenants } from './models';
@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Icon, CreateTicket],
  template: `
    <a class="skip-link" href="#main">Skip to content</a>
    <div class="app-shell">
      <aside class="sidebar" aria-label="Workspace navigation">
        <a class="brand" routerLink="/inbox" aria-label="Relay home"
          ><span class="brand-mark"><i></i><i></i><i></i></span>relay<span class="brand-period"
            >.</span
          ></a
        >
        <label class="workspace-picker"
          ><span class="workspace-avatar">{{ workspaceInitial() }}</span
          ><span class="workspace-label"
            ><span class="eyebrow">WORKSPACE</span
            ><select
              aria-label="Workspace"
              [value]="api.session()?.tenantId ?? 'northstar'"
              [disabled]="switching()"
              (change)="switchTenant($any($event.target).value)"
            >
              @for (tenant of tenants; track tenant.id) {
                <option [value]="tenant.id">{{ tenant.name }}</option>
              }
            </select></span
          ></label
        >
        <div class="nav-label">WORKSPACE</div>
        <nav class="primary-nav">
          <a routerLink="/inbox" routerLinkActive="active"
            ><r-icon name="inbox" /><span>Inbox</span>
            @if (summary()) {
              <span class="nav-count">{{
                summary()!.open + summary()!.inProgress + summary()!.waiting
              }}</span>
            }
          </a>
          <a routerLink="/insights" routerLinkActive="active"
            ><r-icon name="chart" /><span>Insights</span></a
          >
          <a routerLink="/activity" routerLinkActive="active"
            ><r-icon name="activity" /><span>Activity</span></a
          >
        </nav>
        <div class="sidebar-spacer"></div>
        <div class="workspace-note">
          <span class="small-dot"></span> A little clarity. A better response.
          <p>Your team’s conversations,<br />thoughtfully organized.</p>
        </div>
        <nav class="secondary-nav">
          <a routerLink="/engineering" routerLinkActive="active"
            ><r-icon name="code" /><span>Engineering</span><span class="tiny-tag">LAB</span></a
          ><a
            href="https://github.com/Shaktiprasadram22/relay-support-desk"
            target="_blank"
            rel="noopener"
            ><r-icon name="external" /><span>View source</span></a
          >
        </nav>
        <div class="profile">
          <span class="avatar green">{{ api.session()?.role === 'viewer' ? 'DV' : 'MC' }}</span
          ><span
            ><strong>{{ api.session()?.name ?? 'Demo workspace' }}</strong
            ><small>{{
              api.session()?.role === 'viewer' ? 'Read-only access' : 'Support specialist'
            }}</small></span
          >
        </div>
      </aside>
      <div class="workspace-main">
        <header class="topbar">
          <span class="breadcrumb"
            >Workspace <r-icon name="chevron" /> <strong>{{ workspaceName() }}</strong></span
          >
          <div class="topbar-right">
            <span class="demo-indicator"
              ><span class="small-dot"></span
              >{{ api.preview ? 'Browser preview' : 'API connected' }}</span
            ><span
              class="avatar small green"
              [attr.aria-label]="api.session()?.name ?? 'Demo workspace'"
              >{{ api.session()?.role === 'viewer' ? 'DV' : 'MC' }}</span
            >
          </div>
        </header>
        <main id="main" tabindex="-1">
          @if (api.startupError()) {
            <div class="connection-error" role="alert">
              <r-icon name="info" />
              <h1>Let’s reconnect your workspace</h1>
              <p>{{ api.startupError() }}</p>
              <button class="btn primary" (click)="api.initialize()">Try again</button>
            </div>
          } @else {
            <router-outlet />
          }
        </main>
        <footer class="app-footer">
          <span>RELAY <span class="footer-divider">/</span> SUPPORT, WITH CONTEXT.</span
          ><span>{{
            api.preview
              ? 'Sample data · changes stay in this browser'
              : 'Demo accounts · fictional workspace data'
          }}</span>
        </footer>
      </div>
    </div>
    @defer (when notices.composing()) {
      @if (notices.composing()) {
        <r-create-ticket (closed)="notices.composing.set(false)" />
      }
    }
    <div class="toast-region" role="status" aria-live="polite">
      @if (notices.message()) {
        <div class="toast">
          <r-icon name="check" />{{ notices.message()
          }}<button
            class="icon-button"
            aria-label="Dismiss notification"
            (click)="notices.message.set('')"
          >
            <r-icon name="close" />
          </button>
        </div>
      }
    </div>
  `,
})
export class App {
  api = inject(Api);
  notices = inject(Notifications);
  router = inject(Router);
  tenants = tenants;
  summary = signal<Summary | null>(null);
  switching = signal(false);
  workspaceName = () =>
    tenants.find((t) => t.id === this.api.session()?.tenantId)?.name ?? 'Northstar';
  workspaceInitial = () =>
    tenants.find((t) => t.id === this.api.session()?.tenantId)?.initials ?? 'N';
  constructor() {
    effect((onCleanup) => {
      this.api.revision();
      if (!this.api.session()) return;
      const subscription = this.api.summary().subscribe({
        next: (value) => this.summary.set(value),
        error: () => this.summary.set(null),
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }
  async switchTenant(id: string) {
    this.switching.set(true);
    try {
      await this.api.switchWorkspace(id);
      await this.router.navigate(['/inbox']);
      this.notices.show(`Switched to ${this.workspaceName()}`);
    } catch (e) {
      this.notices.show(this.api.error(e));
    } finally {
      this.switching.set(false);
    }
  }
}
