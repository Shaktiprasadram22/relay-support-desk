import { Routes } from '@angular/router';
export const routes: Routes = [
  { path: '', redirectTo: 'inbox', pathMatch: 'full' },
  {
    path: 'inbox',
    title: 'Inbox · Relay',
    loadComponent: () => import('./tickets').then((m) => m.Tickets),
  },
  {
    path: 'tickets/:id',
    title: 'Conversation · Relay',
    loadComponent: () => import('./ticket-details').then((m) => m.TicketDetails),
  },
  {
    path: 'insights',
    title: 'Insights · Relay',
    loadComponent: () => import('./insights').then((m) => m.Insights),
  },
  {
    path: 'activity',
    title: 'Activity · Relay',
    loadComponent: () => import('./activity').then((m) => m.Activity),
  },
  {
    path: 'engineering',
    title: 'Engineering · Relay',
    loadComponent: () => import('./engineering').then((m) => m.Engineering),
  },
  {
    path: '**',
    title: 'Page not found · Relay',
    loadComponent: () => import('./not-found').then((m) => m.NotFound),
  },
];
