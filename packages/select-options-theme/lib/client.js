window.__ModuleLoader__.load({
  id: '@zerodegress/dsh-select-options-theme',
  factory() {
    return {
      apply() {},
    }
  },
  meta: () => ({
    stylesheets: {
      'src/client.css': {
        text: () => `select option,
select optgroup {
  background-color: var(--dsw-alias-bg-layer-2, Canvas) !important;
  color: var(--dsw-alias-label-primary, CanvasText) !important;
}

select option:disabled {
  color: var(--dsw-alias-label-tertiary, GrayText) !important;
}
`,
      },
    },
  }),
})
