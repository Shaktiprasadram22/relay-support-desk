import { Component, input, output, DestroyRef, inject } from '@angular/core';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Icon } from './icon';
@Component({
  selector: 'r-search',
  imports: [Icon],
  template: ` <label class="search-field"
    ><r-icon name="search" /><span class="sr-only">Search tickets</span>
    <input
      type="search"
      [value]="value()"
      placeholder="Search tickets…"
      maxlength="100"
      (input)="typing.next($any($event.target).value)"
    />
  </label>`,
})
export class Search {
  value = input('');
  changed = output<string>();
  typing = new Subject<string>();
  constructor() {
    this.typing
      .pipe(debounceTime(280), distinctUntilChanged(), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((value) => this.changed.emit(value));
  }
}
