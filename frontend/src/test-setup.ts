import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

window.scrollTo = vi.fn()
window.matchMedia = vi.fn((query) => ({ matches: query.includes('prefers-reduced-motion') } as MediaQueryList))
// jsdom exposes the element but does not implement the native dialog methods.
HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
HTMLDialogElement.prototype.close ??= function () { this.open = false }
