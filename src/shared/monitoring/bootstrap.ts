// Side-effect module. ES imports are hoisted and evaluated in order, so
// importing this above any app module in the entry point is what guarantees
// Sentry's handlers are installed before app modules start evaluating —
// calling initCrashReporting() further down the entry file would run too late.
import { initCrashReporting } from './sentry';

initCrashReporting();
