# Auth login background (bg-4)

## Runtime assets (`public/images/`)

| File | Use |
|------|-----|
| `bg-4-1280.jpg` / `.webp` | Viewports ≤ ~1280px (`srcset`) |
| `bg-4-1920.jpg` / `.webp` | Wide desktop (`srcset`) |

`AuthCard` loads these via `<picture>` — **not** the raw `bg-4.JPG` (~13MB).

## Regenerate from master

1. Update `public/images/bg-4.JPG`.
2. `npm run optimize:auth-bg` or `npm run build`.
3. Commit the four `bg-4-{1280,1920}.*` files so deploy/CloudFront serves the correct art (do not rely on the server running sharp).

## Cache (S3 / CloudFront)

Long cache on `dist/images/`; after changing art, invalidate CDN or bump filenames (e.g. `bg-4-1920-v2.webp`).