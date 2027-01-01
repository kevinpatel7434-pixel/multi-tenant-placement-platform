import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withViewTransitions } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth.interceptor';
import { AuthService } from './core/auth.service';

export const appConfig: ApplicationConfig = {
    providers: [
        provideZoneChangeDetection({ eventCoalescing: true }),
        // Page transitions: the browser's view transitions carry the old page out and the
        // new one in on every route change, including back and forward.
        provideRouter(routes, withComponentInputBinding(), withViewTransitions(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
        provideHttpClient(withInterceptors([authInterceptor])),
        // Resolve a stored token into a session before the first route guard runs.
        provideAppInitializer(() => inject(AuthService).bootstrap()),
    ],
};
