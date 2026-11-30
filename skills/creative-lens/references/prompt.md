# 프롬프트 — cinematic image / video generation prompts

Turn the selected text, image or page into prompts for image and video generators (Midjourney, GPT Image, Kling, Veo, Seedance, Higgsfield, etc.). Default look is cinematic live action — film/commercial-grade lighting, lens and color grade — unless the user names a style.

## Step 1 — Pin the visual intent (silent)

From the material, decide: the single subject, the single action, the emotion, and where the viewer's eye should land. One shot = one idea. If the material is abstract (a policy, a statistic), find a concrete human moment that embodies it.

## Step 2 — Three directions

- **A. 정공법** — clean, credible, brand-safe
- **B. 트렌디** — current visual language (texture, unusual angle, color treatment)
- **C. 도발** — unexpected metaphor or framing that still serves the message

## Step 3 — Write each direction

````
### A. 정공법 — (Korean name)
**Image prompt**
```
[Subject], [action], [setting]. [Lighting]. Shot on [camera/lens, focal length, aperture], [composition]. [Color grade], [film texture]. [Mood]. Aspect ratio 9:16.
```
**Video prompt** (one camera move, 5–8s)
```
[Shot size] of [subject] [action]. Camera: [one move, speed]. [Lighting change if any]. [Grade]. [Ambient motion: dust, steam, fabric]. 9:16.
```
**한글 해설**: 조명 … / 렌즈 … / 색 … / 의도 …
**망하는 이유**: (one line — e.g. hands/text rendering risk, too generic, motion too complex)
````

Rules that make prompts work:
- Concrete nouns and physical light beat adjectives ("low tungsten key from frame left, cool window fill" > "beautiful lighting").
- Name the lens and aperture; name the grade ("teal-orange, lifted blacks", "Kodak Portra 400 warmth").
- Video: one camera move per shot, one main subject action; keep it under ~80 words — models drop details past that.
- Avoid on-image text (models misspell, especially Korean); add text in edit.
- Default aspect ratio 9:16 for short-form; follow the user if they specify.
- Don't name living artists or real people; describe the style instead. Flag brand logos or real locations as likeness/trademark risk in one line.

## Step 4 — Model notes (brief, only when useful)

One line per relevant model on how to adapt (e.g. image-to-video: generate A as a still first, then animate with the video prompt to keep consistency). Recommend the order: 이미지 시안 → 승인 → 영상 — generation costs credits.

End with `다음 한 수:`.
