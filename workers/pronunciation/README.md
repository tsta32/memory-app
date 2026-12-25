# Quiz pronunciation Worker

This Worker handles quiz audio only. The quiz sends a 16 kHz, mono PCM WAV
of up to 20 seconds and an English or Japanese reference expression. The Worker makes one
unprompted Azure short-audio recognition request for the quiz transcript,
then a separate scripted request for pronunciation accuracy, fluency,
word accuracy and phoneme accuracy when provided. The second transcript
is discarded. If recognition succeeds but assessment fails, the quiz can still
use the independent transcript and shows that the pronunciation score is
unavailable. No prosody, content, translation, custom model or paid
add-on is requested. Audio, answers and assessment responses are not stored
by the Worker or included in its logs. Azure receives the audio and, in the
second request, the reference sentence. Do not enable audio logging or
provider data logging. The browser keeps a replay URL only for the active
question. A final wrong verdict uses the quiz's existing answer-history
behavior. No voice scores are saved or synced.

## Free capacity

Microsoft documents the base pronunciation assessment price as equivalent to
speech-to-text and prosody as an add-on. The Azure Speech pricing page lists
the F0 monthly speech-to-text allowance of five audio hours. Confirm the
chosen region and F0 resource support the basic real-time short-audio
assessment before enabling the button. The code intentionally has no paid
fallback, and the key cannot disclose the resource SKU to the Worker.

Use a dedicated **Speech F0** resource. Do not share its key with other
apps or upgrade that resource to S0. The Worker reserves the duration of both
requests, rounded up per request, even if a request fails. A Durable Object
keeps a four-hour rolling 31-day cap, a one-second minimum interval between
accepted submissions and one Azure request pair in flight. A completed pair
releases its lease immediately. English and Japanese share this exact budget;
the optional X-Pronunciation-Language header permits only en-US (default) or
ja-JP. Both requests use the selected locale. Japanese responses identify
the locale so an incompatible Worker cannot silently grade as English. An interrupted upstream connection leaves a
lease for at most 30 seconds. The browser shows short retry countdowns before
recording again and distinguishes them from monthly exhaustion. The browser
also permits cancellation and ends a stuck request after 25 seconds. Only numeric quota metadata is persisted. A missing
quota binding, quota exhaustion, or provider failure leaves typing available.
Cloudflare infrastructure has its own plan and limits. Verify its free
allowance before attaching a Worker or Durable Object. Browser speech
recognition is intentionally disabled because offline availability and
provider-specific audio handling could not be established across the target devices.

Sources: [Azure Speech pricing](https://azure.microsoft.com/en-us/pricing/details/cognitive-services/speech-services/),
[assessment availability and pricing](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment#availability-and-pricing),
[short-audio REST and assessment fields](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short),
[Speech quotas](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-services-quotas-and-limits).

## Staging and deployment after review

The [browser-only staging procedure](staging/README.md) prepares a separate
voice Worker and static PWA through GitHub Actions. It requires separate
approval for live deployment. The details below describe the underlying
Worker configuration.

1. In Azure, create a dedicated Speech resource with SKU **F0** in a
   supported region. Confirm the SKU in the resource overview, and retain its
   key privately.
2. In Cloudflare, review and deploy the separate Worker from this directory
   with `wrangler.toml`. Set the encrypted Secrets `AZURE_SPEECH_KEY`,
   `AZURE_SPEECH_REGION` and `VOICE_TOKEN_SHA256`. Keep observability off.
   For staging, set `PWA_ORIGIN` to the staging PWA origin and use a
   separate staging Worker. Do not edit the existing sync Worker.
3. Review the proposed voice authentication before activation. Generate a
   32-byte random token as 64 lowercase hex characters using a local secure
   generator. Set `VOICE_TOKEN_SHA256` to the lowercase SHA-256 hex digest
   of that exact token text without a trailing newline. Distribute the
   token privately through a password manager to authorized learners.
   The PWA remembers the key in browser storage after a successful response,
   scoped to the current device and voice endpoint. It is outside sync and
   backups. A 401 clears the saved key. Clear the app’s site data to remove
   it from a shared browser. The Worker verifies
   it before parsing audio or reserving quota. CORS restricts the browser
   origin independently of authentication. Rotate the voice token if it
   is shared outside the intended group. Keep it separate from the
   existing sync code.
4. Set the empty `endpoint` in `voice-answer.js` to the reviewed
   pronunciation Worker HTTPS origin in the PWA deployment change. Until
   then the microphone control remains hidden. Never put a token or Azure key
   in the PWA config.
5. Before production enablement, on an installed iPhone PWA and Chromebook
   verify microphone consent and denial, local replay, match and mismatch,
   manual verdict, retry, typing fallback, and audio cleanup when leaving
   or backgrounding a question. Use disposable fixtures for quota and
   failure tests. Confirm the selected F0 resource accepts both requests
   with add-ons disabled. Do not record production audio during verification.
