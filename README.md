# settings

A minimal **settings app** for a Solid pod: manage the apps installed under
`/public/apps/`.

- **List** every app installed on the pod (reads the `/public/apps/` LDP container).
- **Open** any app.
- **Update** an app — re-fetches the latest from `solid-apps/<name>` (via jsDelivr `@gh-pages`) and `PUT`s the files back to the pod.
- **Remove** an app — recursively deletes its container.
- **Account** — links to the pod's `account.html` (password, sign-out, identity).

Reads are public; updates and removals use `window.xlogin.authFetch`, so sign in
with the login pill (bottom-right) first.

## Notes

- Update assumes the pod path name matches the `solid-apps/<name>` repo name
  (true for the curated set: pilot, profile, home, hub, chrome, explorer, …).
- Removing a **curated** app may not stick — a pod that auto-installs a default
  bundle on launch will re-add it. Removal is permanent for manually-installed apps.
- All URLs are resolved relative to this page, so it works whether the pod is at
  an origin root or behind a path (e.g. a tunnel).

## License

AGPL-3.0-only.
