import { animate, state, style, transition, trigger } from '@angular/animations';
import { ANI_ENTER_TIMING, ANI_LEAVE_TIMING } from '../../ui/animations/animation.const';

// The mobile drawer gets a longer, softly decelerating slide than the default
// panel transition so opening it reads as a left-edge gesture rather than a cut.
const DRAWER_ENTER_TIMING = '380ms cubic-bezier(0.22, 1, 0.36, 1)';
const DRAWER_LEAVE_TIMING = '260ms cubic-bezier(0.4, 0, 1, 1)';

const HIDE_CONTENT_PROP = CSS.supports('content-visibility', 'hidden')
  ? 'contentVisibility'
  : 'visibility';

export const magicSideNavAnimations = [
  // Mobile animation - slides in from the left (MS To Do Android drawer).
  // The closed drawer stays in the DOM. `content-visibility: hidden` keeps its
  // rows out of the tab order and the accessibility tree, and unlike
  // `visibility` it does not restyle the whole subtree on every toggle (~50ms at
  // 4x CPU throttling, #10820). iOS < 18 lacks it and gets `visibility`.
  trigger('mobileNavLeft', [
    state(
      'hidden',
      style({
        transform: 'translateX(-100%)',
        opacity: 0,
        [HIDE_CONTENT_PROP]: 'hidden',
      }),
    ),
    transition('void => visible, hidden => visible', [
      style({
        transform: 'translateX(-100%)',
        opacity: 0.35,
        [HIDE_CONTENT_PROP]: 'visible',
      }),
      animate(DRAWER_ENTER_TIMING, style({ transform: 'translateX(0)', opacity: 1 })),
    ]),
    transition('visible => hidden, visible => void', [
      animate(
        DRAWER_LEAVE_TIMING,
        style({ transform: 'translateX(-100%)', opacity: 0.35 }),
      ),
    ]),
  ]),
  trigger('mobileBackdrop', [
    transition(':enter', [
      style({ opacity: 0 }),
      animate(ANI_ENTER_TIMING, style({ opacity: 1 })),
    ]),
    transition(':leave', [animate(ANI_LEAVE_TIMING, style({ opacity: 0 }))]),
  ]),
];
