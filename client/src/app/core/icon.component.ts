import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/* One inline SVG icon set for the whole app: hand-drawn 24x24 paths, stroked
   with currentColor at 1.75 so an icon takes the colour of the button or nav
   link it sits in. No icon library and no icon font. */
export type StrokeIconName = 'dashboard' | 'students' | 'drives' | 'verification' | 'pipeline' | 'plans' | 'profile' | 'skills' | 'jobboard' | 'applications' | 'applicants' | 'colleges' | 'upload' | 'download' | 'export' | 'add' | 'delete' | 'edit' | 'save' | 'signout' | 'signin' | 'sun' | 'moon' | 'view' | 'open' | 'replace' | 'submit' | 'check' | 'close' | 'arrowright' | 'arrowup' | 'arrowdown' | 'clock' | 'play' | 'star' | 'ban' | 'refresh' | 'checkcircle' | 'search' | 'bell' | 'menu' | 'help';

/* The quick-action row on a phone uses a second family: two-tone glyphs drawn on the same
   24x24 grid, one filled silhouette at a fifth of the ink plus one solid shape, and an
   optional 2px detail line. Same optical size, same corner radius, same stroke weight
   wherever a line appears, so the nine of them read as one set rather than nine imports. */
export type DuoIconName = 'duo-recruiters' | 'duo-pipeline' | 'duo-insights' | 'duo-plans' | 'duo-assistant' | 'duo-coding' | 'duo-job' | 'duo-applications' | 'duo-mentors';
export type IconName = StrokeIconName | DuoIconName;

type DuoGlyph = { soft?: string[]; solid?: string[]; line?: string[] };

const DUO_ICONS: Record<DuoIconName, DuoGlyph> = {
    // two people: the back one soft, the front one solid
    'duo-recruiters': {
        soft: [
            'M16.4 5.5a2.7 2.7 0 1 0 0 5.4a2.7 2.7 0 1 0 0-5.4',
            'M12.6 19.8v-1.4a3.9 3.9 0 0 1 3.9-3.9h1a3.9 3.9 0 0 1 3.9 3.9v1.4z',
        ],
        solid: [
            'M9.2 5.3a3.3 3.3 0 1 0 0 6.6a3.3 3.3 0 1 0 0-6.6',
            'M2.9 19.8v-1.5a4.4 4.4 0 0 1 4.4-4.4h3.8a4.4 4.4 0 0 1 4.4 4.4v1.5z',
        ],
    },
    // three columns of equal height, the last one soft: a board of stages
    'duo-pipeline': {
        solid: [
            'M5.2 6.6H6.6A1.8 1.8 0 0 1 8.4 8.4V16A1.8 1.8 0 0 1 6.6 17.8H5.2A1.8 1.8 0 0 1 3.4 16V8.4A1.8 1.8 0 0 1 5.2 6.6Z',
            'M11.3 6.6H12.7A1.8 1.8 0 0 1 14.5 8.4V16A1.8 1.8 0 0 1 12.7 17.8H11.3A1.8 1.8 0 0 1 9.5 16V8.4A1.8 1.8 0 0 1 11.3 6.6Z',
        ],
        soft: [
            'M17.4 6.6H18.8A1.8 1.8 0 0 1 20.6 8.4V16A1.8 1.8 0 0 1 18.8 17.8H17.4A1.8 1.8 0 0 1 15.6 16V8.4A1.8 1.8 0 0 1 17.4 6.6Z',
        ],
    },
    // three bars climbing left to right
    'duo-insights': {
        solid: [
            'M5 13.2H6.6A1.4 1.4 0 0 1 8 14.6V16.4A1.4 1.4 0 0 1 6.6 17.8H5A1.4 1.4 0 0 1 3.6 16.4V14.6A1.4 1.4 0 0 1 5 13.2Z',
            'M17.4 6.4H19A1.4 1.4 0 0 1 20.4 7.8V16.4A1.4 1.4 0 0 1 19 17.8H17.4A1.4 1.4 0 0 1 16 16.4V7.8A1.4 1.4 0 0 1 17.4 6.4Z',
        ],
        soft: [
            'M11.2 9.6H12.8A1.4 1.4 0 0 1 14.2 11V16.4A1.4 1.4 0 0 1 12.8 17.8H11.2A1.4 1.4 0 0 1 9.8 16.4V11A1.4 1.4 0 0 1 11.2 9.6Z',
        ],
    },
    // a card: soft body, solid stripe and chip
    'duo-plans': {
        soft: [
            'M3.4 8.6A2.4 2.4 0 0 1 5.8 6.2h12.4A2.4 2.4 0 0 1 20.6 8.6v6.8A2.4 2.4 0 0 1 18.2 17.8H5.8A2.4 2.4 0 0 1 3.4 15.4Z',
        ],
        line: [
            'M3.4 10.6h17.2',
            'M6.6 14.6h3.2',
        ],
    },
    // a big sparkle with a small one: the assistant
    'duo-assistant': {
        solid: [
            'M10.6 3.4c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6z',
        ],
        soft: [
            'M17.6 13.4c.4 2.2 1.5 3.3 3.7 3.7-2.2.4-3.3 1.5-3.7 3.7-.4-2.2-1.5-3.3-3.7-3.7 2.2-.4 3.3-1.5 3.7-3.7z',
        ],
    },
    // a window with angle brackets and a slash
    'duo-coding': {
        soft: [
            'M5 4.6h14A2.2 2.2 0 0 1 21.2 6.8v10.4A2.2 2.2 0 0 1 19 19.4H5A2.2 2.2 0 0 1 2.8 17.2V6.8A2.2 2.2 0 0 1 5 4.6Z',
        ],
        line: [
            'M8.6 9.4 6 12l2.6 2.6',
            'M15.4 9.4 18 12l-2.6 2.6',
            'M13.2 8.4 10.8 15.6',
        ],
    },
    // a briefcase: soft body, solid handle, divider and latch
    'duo-job': {
        soft: [
            'M3.6 9.6A2.2 2.2 0 0 1 5.8 7.4h12.4A2.2 2.2 0 0 1 20.4 9.6v7A2.2 2.2 0 0 1 18.2 18.8H5.8A2.2 2.2 0 0 1 3.6 16.6Z',
        ],
        line: [
            'M8.8 7.4V6.2A1.8 1.8 0 0 1 10.6 4.4h2.8A1.8 1.8 0 0 1 15.2 6.2v1.2',
            'M3.6 12.4h16.8',
            'M12 11.1v2.6',
        ],
    },
    // a page with three lines
    'duo-applications': {
        soft: [
            'M6.6 4.4A2.2 2.2 0 0 1 8.8 2.2h5.4l4.2 4.2v13.2A2.2 2.2 0 0 1 16.2 21.8H8.8A2.2 2.2 0 0 1 6.6 19.6Z',
        ],
        line: [
            'M9.6 9.4h5.2',
            'M9.6 13h5.2',
            'M9.6 16.6h3.2',
        ],
    },
    // a person with a star: mentoring
    'duo-mentors': {
        soft: [
            'M10 11.4a3.7 3.7 0 1 0 0-7.4a3.7 3.7 0 1 0 0 7.4',
            'M2.8 20.6v-1.2A4.4 4.4 0 0 1 7.2 15h5.6a4.4 4.4 0 0 1 4.4 4.4v1.2z',
        ],
        solid: [
            'M18.6 3.2l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z',
        ],
    },
};

const ICONS: Record<StrokeIconName, string[]> = {
    menu: [
        'M4 7h16',
        'M4 12h16',
        'M4 17h16',
    ],
    help: [
        'M20.2 14.2a3.1 3.1 0 0 1-3.1 3.1H9.4L5 20.6V7.9a3.1 3.1 0 0 1 3.1-3.1h9a3.1 3.1 0 0 1 3.1 3.1z',
        'M9.9 8.5a2.2 2.2 0 1 1 3 2.1c-.6.3-.9.7-.9 1.4',
        'M12 14.3h.01',
    ],
    bell: [
        'M18 8.5a6 6 0 1 0-12 0c0 5.2-1.6 6.5-1.6 6.5h15.2S18 13.7 18 8.5',
        'M13.7 19.2a2 2 0 0 1-3.4 0',
    ],
    search: [
        'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
        'M16.4 16.4 21 21',
    ],
    dashboard: [
        'M4 4h6.5v6.5H4z',
        'M13.5 4H20v6.5h-6.5z',
        'M4 13.5h6.5V20H4z',
        'M13.5 13.5H20V20h-6.5z',
    ],
    students: [
        'M15.5 20v-1.5a4 4 0 0 0-4-4h-4a4 4 0 0 0-4 4V20',
        'M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
        'M20 20v-1.5a4 4 0 0 0-3-3.87',
        'M15.5 4.13a4 4 0 0 1 0 7.75',
    ],
    drives: [
        'M3.5 8h17v10.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z',
        'M9 8V6.2A1.7 1.7 0 0 1 10.7 4.5h2.6A1.7 1.7 0 0 1 15 6.2V8',
        'M3.5 12.5h17',
    ],
    verification: [
        'M12 3.2l7 2.6v5.4c0 4.2-2.9 7.7-7 9.1-4.1-1.4-7-4.9-7-9.1V5.8z',
        'M8.6 11.9l2.4 2.4 4.2-4.4',
    ],
    pipeline: [
        'M4 4h4.5v16H4z',
        'M9.8 4h4.5v11H9.8z',
        'M15.5 4H20v7.5h-4.5z',
    ],
    plans: [
        'M3.2 7.6A1.6 1.6 0 0 1 4.8 6h14.4a1.6 1.6 0 0 1 1.6 1.6v8.8a1.6 1.6 0 0 1-1.6 1.6H4.8a1.6 1.6 0 0 1-1.6-1.6z',
        'M3.2 10.4h17.6',
        'M6.6 14.6h3.2',
    ],
    profile: [
        'M12 12.2a3.9 3.9 0 1 0 0-7.8 3.9 3.9 0 0 0 0 7.8',
        'M4.6 20a7.4 7.4 0 0 1 14.8 0',
    ],
    skills: [
        'M11 3.6l1.9 4.4 4.4 1.9-4.4 1.9L11 16.2 9.1 11.8 4.7 9.9l4.4-1.9z',
        'M18 14.6l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z',
    ],
    jobboard: [
        'M4 20V6.2A1.2 1.2 0 0 1 5.2 5h6.6A1.2 1.2 0 0 1 13 6.2V20',
        'M13 10h5.8A1.2 1.2 0 0 1 20 11.2V20',
        'M3 20h18',
        'M6.8 8.6h3.4',
        'M6.8 12.2h3.4',
        'M6.8 15.8h3.4',
        'M16.2 13.4h1',
        'M16.2 17h1',
    ],
    applications: [
        'M8.2 4.2h7.6A1.2 1.2 0 0 1 17 5.4v14.4a1.2 1.2 0 0 1-1.2 1.2H8.2A1.2 1.2 0 0 1 7 19.8V5.4A1.2 1.2 0 0 1 8.2 4.2z',
        'M10 9h4',
        'M10 12.4h4',
        'M10 15.8h2.4',
    ],
    applicants: [
        'M9.4 11.6a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2',
        'M2.8 20v-1.4a4 4 0 0 1 4-4h5.2a4 4 0 0 1 4 4V20',
        'M16.6 12.4l1.9 1.9 3.1-3.4',
    ],
    colleges: [
        'M12 3.2l8.4 4.4H3.6z',
        'M5.8 7.6V17',
        'M9.9 7.6V17',
        'M14.1 7.6V17',
        'M18.2 7.6V17',
        'M3.4 20.4h17.2',
    ],
    upload: [
        'M12 16.4V4.6',
        'M7.6 9L12 4.6 16.4 9',
        'M4.6 15v3.6a1.6 1.6 0 0 0 1.6 1.6h11.6a1.6 1.6 0 0 0 1.6-1.6V15',
    ],
    download: [
        'M12 4.6V16.4',
        'M7.6 12L12 16.4 16.4 12',
        'M4.6 15v3.6a1.6 1.6 0 0 0 1.6 1.6h11.6a1.6 1.6 0 0 0 1.6-1.6V15',
    ],
    export: [
        'M13.4 4.6H20v6.6',
        'M19.6 5L12 12.6',
        'M17.4 14.6v4.4a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6V8.6A1.6 1.6 0 0 1 6.2 7h4.4',
    ],
    add: [
        'M12 5.2v13.6',
        'M5.2 12h13.6',
    ],
    delete: [
        'M4.6 7h14.8',
        'M9.6 7V5.4A1.4 1.4 0 0 1 11 4h2a1.4 1.4 0 0 1 1.4 1.4V7',
        'M6.6 7l.9 11.6a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4L17.4 7',
        'M10.4 11v5.4',
        'M13.6 11v5.4',
    ],
    edit: [
        'M15.4 5.2a2 2 0 0 1 2.8 2.8L9 17.2l-3.7.9.9-3.7z',
        'M14 6.6l3.4 3.4',
    ],
    save: [
        'M5.4 4.6h9.4L19.4 9v9.4a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6V6.2a1.6 1.6 0 0 1 .8-1.6z',
        'M8.6 4.6v4.6h6.4V4.6',
        'M8.6 20v-5.2h6.8V20',
    ],
    signout: [
        'M14.4 4.6H6.2A1.6 1.6 0 0 0 4.6 6.2v11.6a1.6 1.6 0 0 0 1.6 1.6h8.2',
        'M17 8.4l3.6 3.6-3.6 3.6',
        'M20.4 12H10',
    ],
    signin: [
        'M9.6 4.6h8.2A1.6 1.6 0 0 1 19.4 6.2v11.6a1.6 1.6 0 0 1-1.6 1.6H9.6',
        'M7 8.4L3.4 12 7 15.6',
        'M3.6 12H14',
    ],
    sun: [
        'M12 16.4a4.4 4.4 0 1 0 0-8.8 4.4 4.4 0 0 0 0 8.8',
        'M12 2.8v2',
        'M12 19.2v2',
        'M4.9 4.9l1.4 1.4',
        'M17.7 17.7l1.4 1.4',
        'M2.8 12h2',
        'M19.2 12h2',
        'M4.9 19.1l1.4-1.4',
        'M17.7 6.3l1.4-1.4',
    ],
    moon: [
        'M20 14.6A8.6 8.6 0 0 1 9.4 4 8.6 8.6 0 1 0 20 14.6z',
    ],
    view: [
        'M2.6 12S6.1 6.6 12 6.6 21.4 12 21.4 12 17.9 17.4 12 17.4 2.6 12 2.6 12z',
        'M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6',
    ],
    open: [
        'M14 4.6h5.4V10',
        'M19.4 4.6L12 12',
        'M17.6 14v4.4a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6V8.6A1.6 1.6 0 0 1 6.2 7h4.4',
    ],
    replace: [
        'M19.8 12a7.8 7.8 0 1 1-2.6-5.8',
        'M19.8 4.8v4.6h-4.6',
    ],
    submit: [
        'M20.6 3.4L9.8 14.2',
        'M20.6 3.4l-6.8 17.2-3.9-6.6L3.4 10z',
    ],
    check: [
        'M5 12.4l4.6 4.6L19 6.8',
    ],
    close: [
        'M6.4 6.4l11.2 11.2',
        'M17.6 6.4L6.4 17.6',
    ],
    arrowright: [
        'M4.6 12h14.4',
        'M13.6 6.6L19 12l-5.4 5.4',
    ],
    arrowup: [
        'M12 19.4V5',
        'M6.6 10.4L12 5l5.4 5.4',
    ],
    arrowdown: [
        'M12 4.6V19',
        'M6.6 13.6L12 19l5.4-5.4',
    ],
    clock: [
        'M12 20.4a8.4 8.4 0 1 0 0-16.8 8.4 8.4 0 0 0 0 16.8',
        'M12 7.6V12l3 1.8',
    ],
    play: [
        'M8.6 5.4l10 6.6-10 6.6z',
    ],
    star: [
        'M12 4.2l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.8-5.1 2.8 1-5.7-4.1-4 5.7-.8z',
    ],
    ban: [
        'M12 20.4a8.4 8.4 0 1 0 0-16.8 8.4 8.4 0 0 0 0 16.8',
        'M6.4 6.4l11.2 11.2',
    ],
    refresh: [
        'M19.6 12a7.6 7.6 0 1 1-2.5-5.6',
        'M19.6 5v4.4h-4.4',
    ],
    checkcircle: [
        'M12 20.4a8.4 8.4 0 1 0 0-16.8 8.4 8.4 0 0 0 0 16.8',
        'M8.4 12.2l2.6 2.6 4.6-5',
    ],
};

/* The icon is decorative: the button or nav label next to it is the
   accessible name, so the svg is hidden from screen readers rather than
   announcing a duplicate label. */
@Component({
    selector: 'app-icon',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (duo(); as glyph) {
            <svg class="ico ico--duo"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                aria-hidden="true"
                focusable="false">
                @for (d of glyph.soft ?? []; track $index) {
                    <path [attr.d]="d" fill="currentColor" opacity=".2" />
                }
                @for (d of glyph.solid ?? []; track $index) {
                    <path [attr.d]="d" fill="currentColor" />
                }
                @for (d of glyph.line ?? []; track $index) {
                    <path [attr.d]="d" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                }
            </svg>
        } @else {
            <svg class="ico"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
                focusable="false">
                @for (d of paths(); track $index) {
                    <path [attr.d]="d" />
                }
            </svg>
        }
    `,
})
export class IconComponent {
    readonly name = input.required<IconName>();
    readonly paths = computed(() => ICONS[this.name() as StrokeIconName] ?? []);
    readonly duo = computed(() => DUO_ICONS[this.name() as DuoIconName] ?? null);
}
