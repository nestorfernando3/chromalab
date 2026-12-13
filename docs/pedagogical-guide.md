# Open Didactic Sequence for Studying Color and Lighting in ChromaLab

**Author:** Néstor De León  
**Format:** Open virtual laboratory (independent study or workshops in photography, design, cinematography, architecture, and visual semiotics; 3D Studio and Apartment 4A work modularly together)  
**Suggested Pacing:** Two 90-minute studio or remote sessions, or four self-paced 45-minute modules  
**Technical Requirements:** Any modern desktop or mobile browser; runs 100% client-side with zero servers, accounts, or mandatory API keys

---

## Starting Point and Cognitive Conflict

Learners approaching color theory for the first time are usually handed a flat printed wheel, three pairs of complements, and the quiet promise that memorizing angles is enough to light a scene well. The moment a real lamp hits a face or a ceramic vessel, that promise breaks down. A yellow and a blue that claim identical fifty-percent lightness in an HSL picker carry wildly different perceptual weight to the human eye, and a neutral gray shifts warm or cool the instant its surrounding wall changes tone.

The question that anchors this sequence does not ask for a textbook definition; it unsettles easy intuition. If color resides neither inside the lamp alone nor purely inside the object's pigment, how do a subject's emotional reading and spatial depth transform when we change light angle, perceptual OKLCH lightness, and background surround together? ChromaLab invites learners to observe before naming. First you watch how light sculpts or flattens form; only then do you name the chromatic relationship with technical precision and cultural context. There is no trick here.

---

## Pedagogical Intent

This guide helps any independent learner, educator, or visual practitioner bridge perceptual color science and three-dimensional lighting design, connecting verifiable coordinates (HEX, HSL, and OKLCH), three-point lighting geometry (key, fill, and rim), accessibility checks, and semiotic justification.

Analytically, the sequence separates hue, chroma, and perceptual luminance so learners stop confusing numerical HSL saturation with actual retinal brightness. Procedurally, it trains learners to build three-point rigs in an uncluttered studio and then test those decisions inside Apartment 4A, where practical domestic fixtures interact with directional overhead lighting. Critically, it treats color as a situated cultural sign across traditions: from chiaroscuro portraiture and contemporary cinema to hand-painted Caribbean _picó_ sound-system graphics.

---

## Classroom and Self-Study Protocol

The core discipline in lighting practice is isolating one variable at a time. When someone adjusts hue, intensity, three lamp positions, and the backdrop simultaneously, the frame changes, yet nobody can tell which move produced the improvement. Begin each exercise on a neutral subject—the sculptural head or the studio still life—and switch to the OKLCH solid whenever you want to see why high-chroma tones clip along the edge of the sRGB gamut. When you enter Apartment 4A, keep that same discipline: lock one viewpoint first and inspect the coffee-table Calibration Trio before flipping additional zone switches or shifting Kelvin moods. To compare two lighting states with locked camera framing, use the instant **A/B** snapshot toggle available in both 3D Studio and Apartment 4A.

Before finalizing any lighting setup, run two quick diagnostic checks in the laboratory's Vision selector (available in both the 3D Studio top bar and the Apartment 4A controls panel). First, toggle monochrome mode (**Mono**) to verify that the subject keeps readable form and edge separation once hue information disappears. Second, step through the linear-light color-vision-deficiency filters (**Protanopia**, **Deuteranopia**, and **Tritanopia**) to confirm that focal hierarchy never depends solely on a red-green or blue-yellow contrast that collapses for part of the audience.

For fully offline or keyless study, clicking the Tutor button opens a local self-critique panel that computes key-to-fill intensity ratio, angular separation on the top-down rig, backdrop contrast, and warm-cool polarity straight from the active scene. Anyone who holds their own Google AI Studio key can optionally connect it for Socratic dialogue on their semiotic hypothesis; anyone who omits keys loses no core functionality.

---

## Four-Moment Didactic Sequence

| Moment & Pacing                                             | ChromaLab Workspace                                                                                                                                           | Didactic Tension                                                                                                           | Guided Activity & Mediation                                                                                                                                                                                                                                                                                                                                                                                                                            | Learning Evidence                                                                                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Moment 1 (45 min)** Breaking the myth of isolated color   | 3D Studio (`index.html`), Lessons 1 and 5 (_Hue, Saturation and Value_; _Simultaneous Contrast_)                                                              | Why does the exact same gray appear cooler, warmer, or darker depending on the wall behind it?                             | Inspect the OKLCH Solid and toggle the wheel between HSL and OKLCH. In Lesson 5, leave the lamps untouched and cycle through light, dark, and saturated backdrops while checking Mono mode.                                                                                                                                                                                                                                                            | Paired comparison screenshots across two backdrops with a short note on the Chevreul surround effect.                                                                                             |
| **Moment 2 (45 min)** Harmonies and three-point geometry    | 3D Studio, Lessons 2, 3, and 4 (_Complementary_, _Analogous_, _Triadic in Posters_)                                                                           | How can three bold colors share a frame without shouting at equal volume?                                                  | With the harmony lock engaged, rotate the base hue on the wheel to watch coupled lights shift together. Unlock individual hues afterward, move Key, Fill, and Rim nodes on the top-down rig, and enforce a 60-30-10 hierarchy.                                                                                                                                                                                                                         | Exported PNG practice sheet of a triadic or complementary rig verified under Mono and Deuteranopia simulation.                                                                                    |
| **Moment 3 (45 min)** Situated lighting in a lived-in space | Apartment 4A (`apartment.html`): living, study, and kitchen zones, wall switches, Kelvin moods and sliders (1800K to 10000K), Mono/CVD selector, and the trio | What happens when the studio's three-point scheme enters a home where every zone has its own switch and color temperature? | Jump between Entrance, Living Room, Study Corner, and Kitchen & Island. Isolate each zone at its wall switch (E key or click), apply Warm Home 2700K, Neutral Gallery 4000K, Daylight 6500K, and Warm-Cool Split, fine-tune with the continuous 1800K to 10000K zone sliders, compare with A/B, and check the trio under Apartment 4A's Mono mode.                                                                                                     | Two captures from the same viewpoint (2700K versus 6500K) with notes on gray-card drift and cylinder highlights, plus one capture of the warm-cool threshold.                                     |
| **Moment 4 (45 min)** Semiotics, reference, and open rig    | 3D Studio, Lessons 6, 7, and 8 (_Color in Film and Advertising_, _Temperature and Atmosphere_, _Creative Palette_), closing in Apartment 4A                   | When does color stop acting as surface decoration and start functioning as visual argument, on set and at home?            | Select a reference (teal-amber separation in _Blade Runner 2049_, nocturnal blues in _Moonlight_, or fluorescent Caribbean _picó_ graphics). Build it in Sandbox with three or more sources, then carry it into the apartment with wall switches, Kelvin sliders, or Warm-Cool Split. Lock one viewpoint as your final frame and check on the trio (including Mono mode) that hierarchy does not rest on a single highlight. Unity export is optional. | Final PNG practice sheet with HEX, HSL, and OKLCH data, polar angle, 3D (x, y, z) position, Key/Fill ratio, and backdrop HEX/OKLCH, plus one apartment capture and a coherent semiotic rationale. |

---

## Comparative Observation Prompts

To move learners beyond vague descriptions ("it looks nice" or "the blue feels sad"), use prompts that anchor judgment in measurable angles, ratios, and perceptual shifts:

1. **Luminance versus hue:** When you switch from HSL to OKLCH while holding lightness steady at 68%, which lamps gain or lose presence on the model's cheek, and how does Mono mode confirm that shift?
2. **Rig geometry:** As you drag the fill light from near the camera axis out to ninety degrees on the top-down radar, which planes of the bust or still life gain sculptural relief and which shadows deepen?
3. **Cultural translation:** If you adapt the chromatic economy of a Caribbean _picó_ poster (deep dark ground, dominant saturated tone, and electric complementary edge accents) to a soft portrait rig, what must be dialed back in chroma or key-to-fill ratio so skin keeps credibility without losing graphic punch?
4. **Architectural depth:** Inside Apartment 4A, how does perceived hallway depth change when the study desk stays at 2700K while the kitchen runs at 6500K, compared with syncing all practical zones to the active lesson palette?
5. **Switch by switch:** Enter from the Entrance viewpoint with every zone off. Turn on one zone at its wall switch (E key or click) and note which surface reveals the space first: floor, ceiling, wall, or furniture. Repeat with the other two zones and rank them by how much depth they give the corridor.
6. **Three temperatures, one table:** Without leaving the Living Room viewpoint, apply Warm Home 2700K, Neutral Gallery 4000K, and Daylight 6500K. Describe the gray card under each mood with one temperature word and one value word (for example, "amber, mid" or "neutral, high").
7. **A house split in two:** Apply Warm-Cool Split (Living Room at warm 2700K, Study Corner at neutral 4000K, and Kitchen at cool 6500K) and walk from the living room toward the kitchen past the study. Where does warm light stop leading against cool light? Is the threshold marked by furniture, a doorway opening, or only the Kelvin shift? Capture that boundary.
8. **Practical lamp versus rig:** Raise the lesson rig until it competes with the living-room floor lamp. On the metal cylinder, how many highlights do you count and which source makes each one? Lower the rig until the floor lamp reads as the motivating source again.
9. **Picó corner in architecture:** Translate the logic of a Caribbean _picó_ poster (dark ground, saturated dominant, edge accent) into the apartment: switch off two zones, leave one at 2700K, and tint the rig with a complementary accent. Justify which viewpoint reads the hierarchy best.
10. **Rembrandt in the living room:** With study and kitchen off, keep a single warm side source on the living room and find a viewpoint where the matte sphere shows a slow light-to-shadow roll-off. Compare it with the half-shadow in a Rembrandt portrait or a coastal veranda lit by a sodium-vapor bulb against a blue twilight sky.

### Calibration Trio Protocol

Three physical witnesses sit on the living-room coffee table: a matte diffuse sphere, a brushed metal cylinder, and a neutral gray card. They separate what the light actually does from what perceptual memory assumes:

1. **Frame:** Select the Living Room viewpoint with all three objects centered and keep the camera still until you finish the sequence.
2. **4000K reference:** Apply Neutral Gallery 4000K. If the gray card leans toward any tint, note which; that drift comes from room bounce.
3. **Sphere (diffusion and temperature):** Read the lit hue, the softness of the terminator between light and shadow, and the color spilling into the shadow side from secondary fixtures.
4. **Cylinder (specular reflection):** Count the specular highlights, trace each one to its fixture, and verify whether its tint matches the lamp you assumed was dominant.
5. **Gray card (white balance):** Amber means the mixed light sits warmer than neutral; bluish means cooler.
6. **2700K versus 6500K and continuous sweep:** Without moving the camera, log three measurable shifts between 2700K and 6500K (or while sweeping the continuous 1800K to 10000K per-zone Kelvin sliders): sphere tint, cylinder highlight color, and the gray card's drift from 4000K. Store a baseline with the A/B snapshot toggle to compare instantly.
7. **Warm-Cool Split:** With the living room at 2700K, the study at 4000K, and the kitchen at 6500K, check whether the sphere carries two color temperatures simultaneously and whether the cylinder shows differently tinted highlights, echoing dusk cinema's mix of warm tungsten interiors and blue skylight.
8. **Mono check and Kelvin tuning:** Open the Vision/CVD selector in the Apartment 4A controls panel and toggle **Mono** (linear-light grayscale applied directly to the 3D canvas); if the sphere retains sculptural volume and the gray card separates cleanly from the background, hierarchy does not rely on hue alone. If contrast flattens out, sweep the continuous per-zone Kelvin sliders (1800K to 10000K) or adjust zone intensities until tonal structure holds without hue.

---

## Bridging the Virtual Lab to a Physical Studio

ChromaLab does not replace a physical camera, painted backdrop, or diffusion scrim; it gives learners a low-friction space to make mistakes early and walk onto a real set with a tested hypothesis. Every parameter recorded on the exported PNG practice sheet maps directly onto everyday gear, even on a modest budget.

Each exported PNG practice sheet captures the optional author/study title, the 3D render, the chromatic and rig diagram (optionally baking the active CVD or Mono simulation into both alongside a header Vision pill), the backdrop swatch in **HEX and OKLCH**, the **Key/Fill intensity ratio**, and the per-light specification table. Each light entry records HEX, HSL, and OKLCH values, its **polar angle in degrees**, its 3D **`(x, y, z)`** coordinates, and an explicit **`OFF` / `APAGADA`** badge when a light is turned off yet preserved in the rig. In multi-light Sandbox rigs with more than five lamps, the printed table displays up to **5 lights** and appends a **`+N`** overflow indicator (`+N more`) to preserve readability; keep primary rigs focused or document extra accent lights in the written rationale.

The polar angle and 3D `(x, y, z)` coordinates tell you where to place stands relative to the camera axis: a key light set forty-five degrees off-axis and slightly above eye level behaves the same way whether produced by a studio softbox or a sunlit window diffused through tracing paper. The key-to-fill intensity ratio translates straight into lamp-to-subject distance (inverse-square falloff) or passive foam-core bounce and negative fill cards. Chromatic values and Kelvin temperature carry over through lighting gels on tungsten fixtures or RGBWW settings on LED panels, while ChromaLab's backdrop HEX/OKLCH readout lets you audition seamless paper or wall paint tones before rigging a single stand.

### Unity Bridge (Optional)

Apartment 4A runs completely inside the browser; no prompt in this guide requires installing external software. Optionally, the "Export JSON preset" button in the Zones & Lights panel saves the studio rig, each zone's power, intensity, color, and Kelvin temperature, plus the camera pose. The URP project under `unity/Apartment4A` rebuilds the same architectural floor plan and can import that file for real-time engine experiments. Using it requires your own Unity Hub and Unity Editor installation with an active license under Unity's terms; ChromaLab neither installs Unity nor manages licenses, and no assessment criterion depends on this step (see [unity/Apartment4A/README.md](../unity/Apartment4A/README.md)).

---

## Keyboard, Touch, and URL Query Reference

### Educator & LMS Deep-Link Parameters

Share deep links that launch ChromaLab in a specific language, lesson, or embedded LMS frame (Moodle, Canvas, Google Classroom):

| Parameter          | Accepted values                                                                                   | Behavior                                                                                                                                                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `?lang=es` or `en` | `es`, `en`                                                                                        | Sets initial UI language and stays synced when switching between 3D Studio and Apartment 4A.                                                                                                                                                                                                                   |
| `?lesson=<id>`     | `hsv`, `complementary`, `analogous`, `triadic`, `contrast`, `semiotics`, `temperature`, `sandbox` | Opens directly on the chosen lesson in 3D Studio or loads that lesson's lighting palette in Apartment 4A.                                                                                                                                                                                                      |
| `?embed=true`      | `true`, `1`, `yes`, `on`                                                                          | LMS / `<iframe>` embed mode: in 3D Studio skips onboarding, hides header/footer/floating tip, collapses the Controls panel (keeping Lessons open), disables PWA prompts, and locks BYOK API key entry (offline tutor stays active); in Apartment 4A suppresses PWA prompts and preserves `?embed=` navigation. |

### Keyboard & Touch Controls

| Surface          | Input                                                                       | Action                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **3D Studio**    | `Left Arrow` / `Right Arrow`                                                | Previous or next lesson (ignored while typing or adjusting a focused slider).                                            |
| **3D Studio**    | `1` through `8`                                                             | Direct jump to any of the eight lessons.                                                                                 |
| **3D Studio**    | `R`                                                                         | Reset camera orbit.                                                                                                      |
| **3D Studio**    | `Esc`                                                                       | Close open modals or mobile drawers.                                                                                     |
| **3D Studio**    | `Tab` + `Arrow keys` (`Shift` + `Arrow`, `Home`/`End`, `PageUp`/`PageDown`) | Keyboard-adjust color wheel handles (5-degree or 15-degree steps) and top-down rig radar angle and radius.               |
| **Apartment 4A** | `W A S D` or `Arrow keys` + `Shift`                                         | Walk and sprint in first person.                                                                                         |
| **Apartment 4A** | Click canvas / `E` key                                                      | Enter pointer-lock look or toggle a wall switch (within 3.2 m locked, or 4.0 m on unlocked pointer click).               |
| **Apartment 4A** | `Esc`, `Enter` / `Space`                                                    | `Esc` releases pointer lock or collapses the mobile sheet; `Enter` or `Space` toggles the mobile sheet handle.           |
| **Apartment 4A** | Dual touch pads & canvas touch (mobile/tablet)                              | Left pad moves (push to rim to sprint), right pad or single finger looks around, and tapping a nearby switch toggles it. |

---

## BYOK Privacy and Classroom Safety

The formative tutor operates in two independent layers: the **local offline self-critique** runs entirely inside the browser with zero network requests, and the optional **BYOK (Bring Your Own Key)** Gemini Socratic dialogue is strictly opt-in.

- **Session versus device storage:** Once a learner validates their own Google AI Studio key, ChromaLab stores it in `sessionStorage` by default (cleared automatically when the tab closes). It writes to `localStorage` only if the learner explicitly checks "Remember on this device", and removes it immediately when unchecked or when clicking "Clear key".
- **Shared-PC caution:** On shared classroom workstations or lab tablets, instruct learners never to enable "Remember on this device" and to click "Clear key" before leaving the machine.
- **Minimal structured data sent to Google:** When a learner requests Gemini feedback, the browser sends only structured lighting metrics (active lesson, light HEX/OKLCH values and positions, Key/Fill ratio, CVD mode, backdrop color) plus the learner's written hypothesis (capped at 500 characters) directly to `generativelanguage.googleapis.com` with `store: false` and a 20-second timeout. ChromaLab operates no backend server and collects zero telemetry.
- **Automatic iframe/embed BYOK lock:** Inside `?embed=true` or any LMS `<iframe>`, API key input, storage, and live Gemini requests are automatically disabled to protect credentials in embedded contexts, while the offline local self-critique remains 100% active.

---

## Offline and PWA Classroom Prep

ChromaLab is engineered for classrooms with unreliable or zero internet access once cached on the device:

1. **Install as a PWA:** Open ChromaLab once while online in Chrome, Edge, or Safari, then choose "Install app" (desktop address bar) or "Add to Home Screen" (mobile/tablet).
2. **Pre-warming before offline class:** Initial installation precaches the core app shell and the default head model (`head.glb`). Before an offline workshop, load each of the other 6 3D models once, add a rectangular softbox light once if using advanced Sandbox lighting, and visit Apartment 4A (`apartment.html`) once while online so its WebP textures and lazy chunks are stored in browser cache. Typography uses offline-first system font stacks with zero external font downloads.
3. **Non-disruptive update prompt:** Whenever a new release is deployed, ChromaLab shows an accessible update banner ("Update / Later") instead of forcing a mid-session reload, so learners never lose an in-progress hypothesis or lighting rig.

---

## Qualitative Assessment Rubric

| Criterion                                | Accomplished / Independent                                                                                                                                                                                 | Developing                                                                                                                                                | Initial                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Perceptual Rigor & Technical Reading** | Distinguishes hue, chroma, and OKLCH lightness accurately; routinely tests Mono and CVD views so hierarchy holds without relying purely on saturated hues.                                                 | Tunes pleasing color combinations but conflates saturation with perceptual lightness or skips grayscale value verification.                               | Adjusts sliders at random without connecting HEX/OKLCH readouts to surface shading on the 3D subject.            |
| **Spatial & Lighting Construction**      | Places key, fill, and rim angles with clear sculptural intent, silhouette separation, and deliberate temperature contrast across Studio or Apartment 4A.                                                   | Adds multiple lamps, though overlapping angles or equal intensities flatten facial planes and spatial depth.                                              | Lights flatly from the camera axis or stacks redundant lamps that erase shadow structure.                        |
| **Semiotic Judgment & Cultural Context** | Defends hue, contrast, and directional choices through concrete visual references (cinema, portraiture, popular graphics) free of generic clichés.                                                         | States an intended mood but relies on broad generalizations instead of explaining how specific angles and hues construct meaning.                         | Leaves chromatic choices disconnected from any articulated cultural or narrative purpose.                        |
| **Practice Sheet Synthesis**             | Submits a complete PNG practice sheet whose written justification aligns with the recorded light metrics and reflects revision after self-critique.                                                        | Submits complete technical capture, yet the written note merely names colors without explaining their visual function.                                    | Incomplete submission or justification contradicted by the active scene parameters.                              |
| **Architectural Reading & Calibration**  | Uses wall switches, Kelvin moods, and viewpoints as isolated variables; reads the sphere, cylinder, and gray card to explain which source causes each effect and turns it into an intentional final frame. | Compares 2700K and 6500K from one viewpoint and describes shifts on the card and sphere, but alters multiple variables at once or underuses the cylinder. | Walks through the apartment without connecting switches, color temperature, or viewpoints to surface appearance. |
