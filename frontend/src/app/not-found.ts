import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({
  imports: [RouterLink],
  template: `<section class="empty-state page">
    <div class="eyebrow">404 · A WRONG TURN</div>
    <h1>This page isn’t here.</h1>
    <p>The conversation may have moved. Your inbox is a good place to start.</p>
    <a class="btn primary" routerLink="/inbox">Back to inbox</a>
  </section>`,
})
export class NotFound {}
