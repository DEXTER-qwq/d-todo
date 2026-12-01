import { getSimpleMeta, logAdvancedStacktrace } from './global-error-handler.util';

describe('global-error-handler.util', () => {
  describe('getSimpleMeta', () => {
    it('should return meta info string', () => {
      const meta = getSimpleMeta();
      expect(meta).toContain('META:');
      expect(meta).toContain('d todo');
    });
  });

  // -----------------------------------------------------------------------
  // #9647 / #7079: crash reports arriving with no "### Stacktrace" section.
  //
  // logAdvancedStacktrace() runs for EVERY error, while the error dialog is
  // built only for the first one. A throw that repeats (a selector crashing on
  // every store emission) trips the 2-per-5s throttle within milliseconds, and
  // the throttled call resolves ''. Writing that '' back into the dialog
  // stripped the raw err.stack the dialog already had, leaving the user with
  // nothing to copy when reporting.
  // -----------------------------------------------------------------------
  describe('logAdvancedStacktrace', () => {
    const RAW_STACK = 'at doThing (chunk-ABC.js:1:1)';

    let spinnerEl: HTMLElement;
    let stacktraceEl: HTMLElement;

    beforeEach(() => {
      spinnerEl = document.createElement('div');
      spinnerEl.id = 'error-fetching-info-wrapper';
      stacktraceEl = document.createElement('pre');
      stacktraceEl.id = 'stack-trace';
      stacktraceEl.textContent = RAW_STACK;
      document.body.append(spinnerEl, stacktraceEl);
    });

    afterEach(() => {
      spinnerEl.remove();
      stacktraceEl.remove();
    });

    it('should keep the raw stacktrace when no better one can be resolved', async () => {
      // HTTP-shaped errors deterministically resolve to '' — same empty result
      // the throttle produces for a repeating error.
      await logAdvancedStacktrace({
        url: 'https://example.com/api',
        message: 'Boom',
        stack: RAW_STACK,
      });

      expect(stacktraceEl.textContent).toBe(RAW_STACK);
    });

    it('should still remove the loading spinner when no stack could be resolved', async () => {
      await logAdvancedStacktrace({ url: 'https://example.com/api', message: 'Boom' });

      expect(document.getElementById('error-fetching-info-wrapper')).toBeNull();
    });
  });
});
