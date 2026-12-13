# @local/dsh-node-switcher

Adds a compact node-switcher pill in remote Web/PWA mode to jump to a reverse-proxy node selector page (default `/__nodes`), plus optional top-edge clearance for standalone mobile PWAs. Automatically hidden on `localhost` / `127.0.0.1` desktop sessions.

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
