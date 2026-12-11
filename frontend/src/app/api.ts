import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, defer, firstValueFrom, tap, throwError } from 'rxjs';
import { environment } from '../environments/environment';
import {
  Audit,
  Diagnostics,
  ExportJob,
  Page,
  Session,
  Summary,
  Ticket,
  TicketDetail,
  TicketInput,
  TicketQuery,
  TicketUpdate,
} from './models';
import type { DemoStore } from './demo';

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private demo?: DemoStore;
  readonly preview = environment.preview;
  readonly session = signal<Session | null>(null);
  readonly startupError = signal('');
  readonly revision = signal(0);
  private get tenant() {
    return this.session()?.tenantId ?? 'northstar';
  }
  private get headers() {
    return new HttpHeaders({ Authorization: `Bearer ${this.session()?.token ?? ''}` });
  }
  async initialize() {
    try {
      this.startupError.set('');
      if (this.preview && !this.demo) {
        const { DemoStore } = await import('./demo');
        this.demo = new DemoStore();
        await this.demo.initialize();
      }
      await this.switchWorkspace('northstar');
    } catch (error) {
      this.startupError.set(this.error(error));
    }
  }
  async switchWorkspace(tenantId: string, role = this.session()?.role ?? 'agent') {
    const session = this.preview
      ? {
          tenantId,
          role,
          name: role === 'viewer' ? 'Demo viewer' : 'Maya Chen',
          userId: role === 'viewer' ? 'viewer' : 'maya',
          token: '',
        }
      : await firstValueFrom(
          this.http.post<Session>(`${environment.apiOrigin}/api/auth/demo`, { tenantId, role }),
        );
    this.session.set(session);
    this.revision.update((n) => n + 1);
  }
  list(query: TicketQuery): Observable<Page<Ticket>> {
    return this.preview
      ? defer(() => this.demo!.list(this.tenant, query))
      : this.http.get<Page<Ticket>>(`${environment.apiOrigin}/api/tickets`, {
          headers: this.headers,
          params: new HttpParams({ fromObject: { ...query } }),
        });
  }
  detail(id: string): Observable<TicketDetail> {
    return this.preview
      ? defer(() => this.demo!.detail(this.tenant, id))
      : this.http.get<TicketDetail>(
          `${environment.apiOrigin}/api/tickets/${encodeURIComponent(id)}`,
          { headers: this.headers },
        );
  }
  summary(): Observable<Summary> {
    return this.preview
      ? defer(() => this.demo!.summary(this.tenant))
      : this.http.get<Summary>(`${environment.apiOrigin}/api/summary`, { headers: this.headers });
  }
  activity(): Observable<Audit[]> {
    return this.preview
      ? defer(() => this.demo!.activity(this.tenant))
      : this.http.get<Audit[]>(`${environment.apiOrigin}/api/activity`, { headers: this.headers });
  }
  private writable<T>(operation: () => Observable<T>): Observable<T> {
    if (this.session()?.role === 'viewer')
      return throwError(
        () => new Error('Viewer access is read-only. Switch to agent access to make changes.'),
      );
    return operation().pipe(tap(() => this.revision.update((n) => n + 1)));
  }
  create(input: TicketInput, key: string): Observable<Ticket> {
    return this.writable(() =>
      this.preview
        ? defer(() => this.demo!.create(this.tenant, input, key))
        : this.http.post<Ticket>(`${environment.apiOrigin}/api/tickets`, input, {
            headers: this.headers.set('Idempotency-Key', key),
          }),
    );
  }
  update(id: string, change: TicketUpdate): Observable<Ticket> {
    return this.writable(() =>
      this.preview
        ? defer(() => this.demo!.update(this.tenant, id, change))
        : this.http.patch<Ticket>(
            `${environment.apiOrigin}/api/tickets/${encodeURIComponent(id)}`,
            change,
            { headers: this.headers.set('If-Match', `"${change.version}"`) },
          ),
    );
  }
  reply(id: string, body: string, internal: boolean): Observable<unknown> {
    return this.writable<unknown>(() =>
      this.preview
        ? defer(() => this.demo!.reply(this.tenant, id, body, internal))
        : this.http.post(
            `${environment.apiOrigin}/api/tickets/${encodeURIComponent(id)}/replies`,
            { body, internal },
            { headers: this.headers },
          ),
    );
  }
  export(): Observable<ExportJob> {
    return this.writable(() =>
      this.preview
        ? defer(() => this.demo!.export(this.tenant))
        : this.http.post<ExportJob>(
            `${environment.apiOrigin}/api/exports`,
            {},
            { headers: this.headers },
          ),
    );
  }
  job(id: string): Observable<ExportJob> {
    return this.preview
      ? defer(() => this.demo!.job(this.tenant, id))
      : this.http.get<ExportJob>(`${environment.apiOrigin}/api/exports/${encodeURIComponent(id)}`, {
          headers: this.headers,
        });
  }
  diagnostics(): Observable<Diagnostics> {
    return this.http.get<Diagnostics>(`${environment.apiOrigin}/api/diagnostics`, {
      headers: this.headers,
    });
  }
  rateProbe(): Observable<unknown> {
    return this.http.get(`${environment.apiOrigin}/api/diagnostics/rate-limit`, {
      headers: this.headers,
    });
  }
  async resetDemo() {
    if (this.demo) {
      await this.demo.reset();
      this.revision.update((n) => n + 1);
    }
  }
  error(error: unknown): string {
    if (error instanceof HttpErrorResponse)
      return (
        error.error?.detail ??
        (error.status === 0
          ? 'The API is unavailable. Check the connection and try again.'
          : error.status === 401
            ? 'Your demo session expired. Reload to reconnect.'
            : `The request failed (${error.status}). Please try again.`)
      );
    return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  }
}
