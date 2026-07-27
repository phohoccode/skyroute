# M14 Accessibility Test Coverage

| Area | Automated coverage | Residual manual check |
| --- | --- | --- |
| Labels and errors | Key form source audit; `aria-invalid`/`aria-describedby`; validation-summary component and wizard tests | Screen-reader announcement order and wording |
| Validation focus | Wizard invalid step remains stable and first field receives focus; React Hook Form form tests | Browser scroll position at 200% zoom |
| Dialogs and drawers | Admin dialog initial focus/Escape; shared focus-boundary source audit; existing shell tests | Full Tab/Shift+Tab cycle in Chrome and mobile drawer gesture |
| Keyboard planner | Route add/edit/remove/reorder, selection, tabs, analysis focus restoration, explicit final submit | MapLibre keyboard behavior with production style |
| Touch targets | Static audit of shared/action classes using 44 px `min-h-11`/`min-w-11` | Physical device reach and browser text scaling |
| Status meaning | Text-bearing status badges/findings and labeled map legend | High-contrast mode and color-vision simulation |
| Desktop/tablet/mobile | Source assertions for stable map height, responsive tabs/columns, mobile report cards; production route smoke | Visual overlap and safe-area checks at the viewport matrix |
| Map failure | Boundary test confirms stable fallback, coordinate-editor message, retry, and no page reload | Real chunk/network failure in Chrome DevTools |
| Planner regressions | Existing wizard tests cover battery retention, no step-submit, explicit save, duplicate lock, conflict/dirty state; route tests cover form persistence | Real API refetch during tab focus/resize |
| Production paths | Verifier starts built Next on a random port and smokes login, dashboard, new, edit, and report routes | Authenticated browser interaction; no browser automation dependency exists |

## Static audit gates

`verify:m14-accessibility-planner` rejects positive `tabIndex`, a missing label/error association in key forms, removal of keyboard waypoint reorder, color-only Admin status output, mobile report table scrolling, loss of the coordinate-editor map fallback, page reload from map retry, and loss of the viewport shell boundary.

The focused Vitest set is intentionally additive to `pnpm test` and `pnpm test:ci`; it does not replace the full frontend or API suites.

