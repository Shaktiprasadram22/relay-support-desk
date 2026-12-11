import { Component, input, output, computed } from '@angular/core';
import { Icon } from './icon';
@Component({
  selector: 'r-pagination',
  imports: [Icon],
  template: ` <nav class="pagination" aria-label="Ticket pagination">
    <span class="muted"
      >{{ total() ? (page() - 1) * pageSize() + 1 : 0 }}–{{ end() }} of
      <strong>{{ total() }}</strong> tickets</span
    >
    <div class="page-controls">
      <button
        class="btn quiet"
        [disabled]="page() <= 1 || busy()"
        (click)="changed.emit(page() - 1)"
        aria-label="Previous page"
      >
        <r-icon name="arrow" />
      </button>
      <span class="page-current" aria-live="polite">Page {{ page() }} of {{ pages() }}</span>
      <button
        class="btn quiet"
        [disabled]="page() >= pages() || busy()"
        (click)="changed.emit(page() + 1)"
        aria-label="Next page"
      >
        <r-icon name="chevron" />
      </button>
    </div>
  </nav>`,
})
export class Pagination {
  page = input(1);
  pageSize = input(12);
  total = input(0);
  busy = input(false);
  changed = output<number>();
  pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  end = computed(() => Math.min(this.page() * this.pageSize(), this.total()));
}
