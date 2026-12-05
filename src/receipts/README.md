# Backend receipt OCR frontend

Backend developer confirmed staging deployment and real-receipt testing on 23 November 2026.
This is backend-reported evidence; frontend real-device acceptance remains pending.
POST /api/receipts/ocr uses the shared Bearer session, multipart field file,
and a byte-backed JPEG part. Do not set Content-Type manually: Expo supplies the
boundary. Successful HTTP 200 text feeds the existing receipt parser unchanged.
Review/manual corrections and transaction submission remain unchanged.

## Staging activation

Set EXPO_PUBLIC_API_URL to the confirmed HTTPS staging API and
EXPO_PUBLIC_RECEIPT_OCR_ENABLED=true in the staging build environment.
The `staging` EAS profile now inherits preview APK settings and explicitly sets
EXPO_PUBLIC_API_URL=https://tallyspendapi-staging.up.railway.app and
EXPO_PUBLIC_RECEIPT_OCR_ENABLED=true. Existing preview/production are unchanged.
Build only when authorized: `eas build --platform android --profile staging`.
For local Expo testing set those two variables before `npx expo start --clear`.
Use a clean test installation and create a staging-only account. Do not reuse
production sessions or customer receipts; staging has a separate database.
The adapter explicitly rejects the current production hostname. Production
activation requires a separate reviewed change; do not work around the guard.
No provider key belongs in Expo environment variables, source or build profiles.

Images start at longest side 1600px and JPEG quality 0.7. Bounded retries reduce
quality/dimensions; actual bytes must be <= 1,000,000, matching the confirmed decimal-byte limit. The backend caps multipart
requests at 1,100,000 bytes and fully decoded images at 4000 x 4000. The client
sends one JPEG, at most 1600px on its longest side, with a generic filename. HEIC/library sources are re-encoded as JPEG. Generated
compression files are deleted after reading; originals remain for receipt review.
Deletion failures rely on OS cache cleanup. No image or OCR text is added to
AsyncStorage, logs or transaction storage by the OCR adapter.

One scan runs at a time. Closing the scanner, backgrounding or changing account
aborts requests and stale results are ignored. A 60-second overall timeout covers
preparation, upload, authentication refresh and the backend's 30-second timeout.
Backend 400/413/422/429/502/503/504 messages are displayed. There are no automatic
provider-error retries; the existing authenticated client can retry once after
401 refresh. Users can manually retry or enter receipt details. Backend minute
and daily rate limits are authoritative. Valid Retry-After seconds on 429 block
subsequent scans for that account during this app process; expiry never triggers
an automatic request. This local cooldown does not survive process termination;
the server must continue enforcing both limits. New too_many_files, invalid_image,
image_too_large and ocr_unavailable messages are displayed.

## Release and validation

expo-image-manipulator is a new native dependency: rebuild development clients
and the Android APK before native testing. Nothing has been built or distributed.
Mocked tests cover size enforcement, compression fallback, cancellation, request
shape, error messages and token refresh. Test real Android/iOS camera/gallery
images, orientation, receipt readability, 1 MB boundaries, revoked sessions,
rate limits, cancellation and temporary-file cleanup on staging before enabling.

The former provider credential is removed from current application source. Older
APKs, git history and prior generated build caches may still contain it. The
backend owner must coordinate old-key revocation/rotation with rollout. No
production credential was changed and no receipt was uploaded during this work.

## Provider settings and handoff

The previous direct OCR.space request set OCREngine=2 and language=eng; it did
not send isTable. The frontend now sends no provider options or provider key.
The existing parser trims lines, and regression testing confirms trailing tabs
plus CRLF preserve merchant, total, date, category and items. Engine 2 with
isTable=true can remain for staging; evaluate actual table layouts on devices
before production. Raw text remains unchanged when passed to the parser.

Backend reports signature/byte validation, decode checks, EXIF/GPS stripping,
in-memory image disposal and metadata-only logging. These are not verified by
frontend tests. Confirm device upload/refresh/cancellation, minute/day cooldowns,
and real receipt extraction before production activation. Production remains
blocked by the client guard. No deployment, APK distribution, credential rotation
or live receipt upload was performed in this frontend change. Coordinate old-key
revocation after the approved replacement build rollout; older APKs still expose it.
