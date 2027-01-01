import { Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark';
const STORAGE_KEY = 'cpp.theme.v1';

function readTheme(): Theme {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
    } catch {
        // Fall through to the default.
    }
    return 'light';
}

/** Light and dark mode for the whole app. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
    private readonly current = signal<Theme>(readTheme());
    readonly theme = this.current.asReadonly();

    constructor() {
        this.apply(this.current());
    }

    toggle(): void {
        this.set(this.current() === 'dark' ? 'light' : 'dark');
    }

    set(theme: Theme): void {
        this.current.set(theme);
        this.apply(theme);
        try {
            localStorage.setItem(STORAGE_KEY, theme);
        } catch {
            // Ignore: the theme still applies for this tab.
        }
    }

    private apply(theme: Theme): void {
        document.documentElement.setAttribute('data-theme', theme);
    }
}
