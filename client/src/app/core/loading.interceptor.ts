import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoadingService } from './loading.service';

/**
 * Every request the app makes counts towards the loader, except the ones that pass
 * `X-Silent: 1` because they are background housekeeping the page never waits on.
 */
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
    if (req.headers.has('X-Silent')) return next(req);
    const loading = inject(LoadingService);
    loading.start();
    return next(req).pipe(finalize(() => loading.stop()));
};
