# Japanese voice candidate release (PR #44)

The test-named Worker now serves the production Pages origin. The historical
two-Worker staging workflow must not be used unchanged. This one-off protected
branch workflow reuses the exact passing app CI (run 325, head
a86ebc3fd1c71671bc1fe4d48ead6981384d44d6). Only its deployment tooling differs.
It uses the existing voice-staging account and secret, verifies the existing
Worker ownership, known origin, settings, single active version and exact
quota namespace, and stops rather than changing any unexpected binding or
permission. The static staging Worker and production sync Worker are untouched.

The Cloudflare Versions API creates an inactive candidate with the exact
reviewed code and all bindings inherited explicitly from the currently deployed
version, except a random candidate-only bearer digest. The ephemeral bearer
never leaves the protected runner except to the candidate endpoint, is not
logged or persisted, and is not an Azure credential. A final version inherits
**all** original bindings from the pinned original version, and must reject
that ephemeral bearer. No quota reset or migration. Both candidate requests
consume the same existing rolling limit. The public version URL is enabled
temporarily only after checking retained versions' known authorization/origin
guards, and restored before cutover. A cleanup step repeats restoration if
needed. Stop on any uncertain configuration or concurrent deployment. Deploy
the final version only after independent Japanese and English recognition and
pronunciation scores pass. Verify CORS and authorization after cutover; roll
back the previous version if that check fails, without force or quota changes.
The main PR remains separate until the remote result is verified.

The two short, publicly licensed recordings are pinned in release-audio.json
as gzip-compressed base64 16 kHz mono PCM WAV with 0.6 seconds of padding
for recognition. Both modified files are SHA-256 verified at runtime. No learner
data or recordings are used. The modified Japanese sample remains CC BY-SA 4.0,
and the English sample remains public domain. No runtime downloads or codecs
are needed.
- [Ja-konnichiwa.ogg](https://commons.wikimedia.org/wiki/File:Ja-konnichiwa.ogg)
  by Spesco, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
- [En-us-hello.ogg](https://commons.wikimedia.org/wiki/File:En-us-hello.ogg)
  by Dvortygirl, public domain.
