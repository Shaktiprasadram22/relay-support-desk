import {
  Component,
  inject,
  signal,
  output,
  viewChild,
  ElementRef,
  afterNextRender,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api } from './api';
import { Icon } from './icon';
import { Notifications } from './notifications';
import { TicketInput, agents, categories } from './models';
@Component({
  selector: 'r-create-ticket',
  imports: [FormsModule, Icon],
  template: `
    <dialog
      #dialog
      class="compose-dialog"
      aria-labelledby="compose-title"
      (cancel)="cancel($event)"
    >
      <form #form="ngForm" (ngSubmit)="form.valid && submit()">
        <div class="dialog-heading">
          <div>
            <div class="eyebrow">START A CONVERSATION</div>
            <h2 id="compose-title">New ticket</h2>
          </div>
          <button
            type="button"
            class="icon-button"
            (click)="close()"
            [disabled]="busy()"
            aria-label="Close new ticket"
          >
            <r-icon name="close" />
          </button>
        </div>
        <p class="muted">Give your team the context they need to help.</p>
        <label class="form-field"
          >Subject
          <input
            name="title"
            [(ngModel)]="model.title"
            required
            minlength="4"
            maxlength="180"
            placeholder="What can we help with?"
            autofocus
        /></label>
        <div class="form-grid">
          <label class="form-field"
            >Customer name
            <input
              name="name"
              [(ngModel)]="model.requesterName"
              required
              maxlength="80"
              placeholder="Jordan Lee" /></label
          ><label class="form-field"
            >Customer email
            <input
              name="email"
              type="email"
              [(ngModel)]="model.requesterEmail"
              required
              email
              maxlength="200"
              placeholder="jordan@example.com"
          /></label>
        </div>
        <label class="form-field"
          >Description
          <textarea
            aria-label="Description"
            aria-describedby="description-hint"
            name="description"
            [(ngModel)]="model.description"
            required
            minlength="10"
            maxlength="10000"
            rows="5"
            placeholder="What happened? What were you expecting? Include any useful details."
          ></textarea
          ><span id="description-hint" class="field-hint"
            >At least 10 characters. Please use fictional details in this demo.</span
          ></label
        >
        <div class="form-grid three">
          <label class="form-field"
            >Category
            <select aria-label="Category" name="category" [(ngModel)]="model.category">
              @for (c of categories; track c) {
                <option>{{ c }}</option>
              }
            </select></label
          ><label class="form-field"
            >Priority
            <select aria-label="Priority" name="priority" [(ngModel)]="model.priority">
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select></label
          ><label class="form-field"
            >Assign to
            <select aria-label="Assign to" name="assignee" [(ngModel)]="model.assigneeId">
              <option [ngValue]="null">Unassigned</option>
              @for (a of agents; track a.id) {
                <option [value]="a.id">{{ a.name }}</option>
              }
            </select></label
          >
        </div>
        @if (error()) {
          <p class="form-error" role="alert">{{ error() }}</p>
        }
        <div class="dialog-footer">
          <span class="muted"><r-icon name="lock" />Visible to your workspace</span>
          <div>
            <button type="button" class="btn" (click)="close()" [disabled]="busy()">Cancel</button
            ><button type="submit" class="btn primary" [disabled]="busy() || !form.valid">
              {{ busy() ? 'Creating…' : 'Create ticket' }}<r-icon name="chevron" />
            </button>
          </div>
        </div>
      </form>
    </dialog>
  `,
})
export class CreateTicket {
  api = inject(Api);
  router = inject(Router);
  notices = inject(Notifications);
  closed = output<void>();
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  agents = agents;
  categories = categories;
  busy = signal(false);
  error = signal('');
  private key = crypto.randomUUID();
  private lastPayload = '';
  model: TicketInput = {
    title: '',
    description: '',
    requesterName: '',
    requesterEmail: '',
    priority: 'normal',
    category: 'Product',
    assigneeId: null,
  };
  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }
  close() {
    if (!this.busy()) {
      this.dialog().nativeElement.close();
      this.closed.emit();
    }
  }
  cancel(event: Event) {
    event.preventDefault();
    this.close();
  }
  async submit() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const payload = JSON.stringify(this.model);
    if (payload !== this.lastPayload) {
      this.key = crypto.randomUUID();
      this.lastPayload = payload;
    }
    try {
      const ticket = await firstValueFrom(this.api.create(this.model, this.key));
      this.busy.set(false);
      this.close();
      await this.router.navigate(['/tickets', ticket.id]);
      this.notices.show('Ticket created. Your team has the context.');
    } catch (e) {
      this.error.set(this.api.error(e));
    } finally {
      this.busy.set(false);
    }
  }
}
