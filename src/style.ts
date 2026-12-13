/**
 * Theme-aware styles: colors derive from `currentColor` so the panel follows the app's light/dark theme.
 * Status hues are subtle accents mixed into the foreground, never fixed backgrounds.
 */
export const css = /* css */ `
.tm-root {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 8px;
  height: 100%;
  box-sizing: border-box;
  min-height: 0;
  font-size: 13px;
  line-height: 1.35;
  --tm-pending: color-mix(in srgb, currentColor 55%, transparent);
  --tm-progress: color-mix(in srgb, #f59e0b 70%, currentColor);
  --tm-done: color-mix(in srgb, #22c55e 72%, currentColor);
  --tm-cancelled: color-mix(in srgb, #ef4444 62%, currentColor);
}

.tm-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px 2px;
}

.tm-title {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tm-chip {
  flex: none;
  min-width: 34px;
  padding: 2px 8px;
  border-radius: 999px;
  text-align: center;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, currentColor 10%, transparent);
  color: color-mix(in srgb, currentColor 75%, transparent);
}

.tm-progress {
  height: 4px;
  margin: 0 4px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, currentColor 12%, transparent);
}

.tm-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--tm-done);
  transition: width 180ms ease;
}

.tm-filters {
  display: flex;
  gap: 3px;
  margin: 0 2px;
  padding: 3px;
  border-radius: 7px;
  background: color-mix(in srgb, currentColor 5%, transparent);
  overflow-x: auto;
  scrollbar-width: none;
}
.tm-filters::-webkit-scrollbar { display: none; }

.tm-filter {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: color-mix(in srgb, currentColor 60%, transparent);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
.tm-filter:hover {
  background: color-mix(in srgb, currentColor 8%, transparent);
  color: currentColor;
}
.tm-filter[data-active="true"] {
  background: color-mix(in srgb, currentColor 14%, transparent);
  color: currentColor;
  font-weight: 600;
}
.tm-filter:focus-visible {
  outline: 1px solid color-mix(in srgb, currentColor 45%, transparent);
  outline-offset: -1px;
}

.tm-filter-count {
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: color-mix(in srgb, currentColor 55%, transparent);
}

.tm-list {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.tm-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 4px 4px 4px 6px;
  border-radius: 6px;
  transition: background-color 120ms ease;
}
.tm-row:hover {
  background: color-mix(in srgb, currentColor 6%, transparent);
}
.tm-row[data-focused="true"] {
  background: color-mix(in srgb, currentColor 10%, transparent);
  box-shadow: inset 2px 0 0 var(--tm-progress);
}

.tm-check {
  flex: none;
  display: inline-flex;
  align-items: center;
}

.tm-status {
  flex: none;
  max-width: 92px;
  padding: 1px 6px;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 999px;
  background: transparent;
  color: var(--tm-pending);
  font: inherit;
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tm-status:hover {
  border-color: color-mix(in srgb, currentColor 30%, transparent);
  filter: brightness(1.1);
}
.tm-status:focus-visible {
  outline: 1px solid color-mix(in srgb, currentColor 45%, transparent);
  outline-offset: 1px;
}
.tm-status[data-tone="progress"] { color: var(--tm-progress); border-color: color-mix(in srgb, #f59e0b 28%, transparent); }
.tm-status[data-tone="done"] { color: var(--tm-done); border-color: color-mix(in srgb, #22c55e 28%, transparent); }
.tm-status[data-tone="cancelled"] { color: var(--tm-cancelled); border-color: color-mix(in srgb, #ef4444 22%, transparent); opacity: 0.8; }

.tm-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tm-row[data-tone="done"] .tm-text {
  color: color-mix(in srgb, currentColor 60%, transparent);
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, currentColor 30%, transparent);
}
.tm-row[data-tone="cancelled"] .tm-text {
  color: color-mix(in srgb, currentColor 45%, transparent);
  text-decoration: line-through;
}

.tm-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 18px 8px;
  text-align: center;
  font-size: 12px;
  color: color-mix(in srgb, currentColor 55%, transparent);
}

.tm-clear-filter {
  padding: 3px 10px;
  border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
  border-radius: 999px;
  background: transparent;
  color: color-mix(in srgb, currentColor 75%, transparent);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.tm-clear-filter:hover {
  border-color: color-mix(in srgb, currentColor 35%, transparent);
  background: color-mix(in srgb, currentColor 8%, transparent);
  color: currentColor;
}
.tm-clear-filter:focus-visible {
  outline: 1px solid color-mix(in srgb, currentColor 45%, transparent);
  outline-offset: 1px;
}
`
