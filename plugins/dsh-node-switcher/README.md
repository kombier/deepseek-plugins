# @local/dsh-node-switcher

Adds a compact node-switcher pill and optional top-edge clearance **only in standalone PWAs**. The pill opens the reverse proxy's node selector (default `/__nodes`).

The plugin runs on HTTP(S) pages when `display-mode: standalone` matches or iOS reports `navigator.standalone === true`. Regular browser tabs and the native DSH desktop app (`dsh-app:`) get no button, extra padding, or theme observer.

## Configuration

All fields are optional and can be overridden in your local `~/.dsh/profiles/desktop/cordis.patch.yml`:

```yaml
- id: dsh-node-switcher
  config:
    cookieName: dsh_node      # Routing cookie read for the active node ID
    switchPath: /__nodes      # Same-origin switcher page path
    defaultLabel: Nodes       # Fallback label when the routing cookie is absent
    standaloneTopOffset: 14   # Extra top padding (px) in standalone PWA mode; 0 disables
    labels:                   # Optional display name overrides keyed by cookie value
      home: Home
      work: Work
```

When `labels` does not define an entry for the active cookie value, the raw value is uppercased and displayed automatically.
