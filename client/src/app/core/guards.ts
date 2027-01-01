import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { Role, homeFor } from './models';

export const authGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (auth.signedIn()) return true;
    return router.createUrlTree(['/login']);
};

export const guestGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.signedIn() ? router.createUrlTree([homeFor(auth.role())]) : true;
};

/** Each route belongs to one role; anyone else is sent to their own home. */
export const roleGuard = (...roles: Role[]): CanActivateFn => () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (!auth.signedIn()) return router.createUrlTree(['/login']);
    return roles.includes(auth.role() as Role) ? true : router.createUrlTree([homeFor(auth.role())]);
};

/** Sends / to the role's own landing page. */
export const homeGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return router.createUrlTree([auth.signedIn() ? homeFor(auth.role()) : '/login']);
};

/** The public landing page. A signed-in user goes straight to their own home. */
export const landingGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.signedIn() ? router.createUrlTree([homeFor(auth.role())]) : true;
};
