/**
 * Level 3 Cycles Multi-Zone Path-Traced Global Illumination (GI) Runtime
 *
 * Packs 4 Blender Cycles OIDN-denoised indirect irradiance atlases
 * (living, study, kitchen, moon) + 1 ray-traced 0.95m Ambient Occlusion atlas
 * into ONE single 2048x1024 sRGB WebP mega-atlas (`gi_atlas.webp`, ~41 KB)
 * sampled via a single GPU texture unit (`uGiAtlas`) and world-space analytical
 * 6-face UV projection on architectural shell materials.
 *
 * Mega-atlas layout (Three.js flipY=true, origin bottom-left):
 *   - AO (1024x1024):      u in [0.00, 0.50], v in [0.00, 1.00]
 *   - Living (512x512):    u in [0.50, 0.75], v in [0.50, 1.00]
 *   - Study (512x512):     u in [0.75, 1.00], v in [0.50, 1.00]
 *   - Kitchen (512x512):   u in [0.50, 0.75], v in [0.00, 0.50]
 *   - Moon (512x512):      u in [0.75, 1.00], v in [0.00, 0.50]
 *
 * Because light transport is linear, every zone's Kelvin/hex color, intensity,
 * and on/off transition re-lights the baked Cycles multi-bounce GI live at 60fps
 * with 0% idle GPU cost, 1 texture unit, and 0 extra draw calls or geometries.
 */
import {
    DataTexture,
    TextureLoader,
    RGBAFormat,
    SRGBColorSpace,
    ClampToEdgeWrapping,
    LinearFilter,
    Vector3
} from 'three';
import { resolveApartmentTextureUrl } from './textures.js';

const GI_RANGE = 2.0;
const GI_ATLAS_FILENAME = 'gi_atlas.webp';

const giTextureCache = new Map();
const giInFlight = new Map();
let giLoader = null;

function isNodeLikeEnv() {
    return typeof document === 'undefined' || typeof window === 'undefined';
}

function makeStubTexture() {
    const data = new Uint8Array([0, 0, 0, 255]);
    const tex = new DataTexture(data, 1, 1, RGBAFormat);
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = ClampToEdgeWrapping;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

/**
 * Shared uniform block referenced by all architectural shell materials.
 */
export function createApartmentGiUniforms() {
    const stub = makeStubTexture();

    const uniforms = {
        uGiAtlas: { value: stub },
        uGiLivingColor: { value: new Vector3(1, 0.85, 0.66) },
        uGiStudyColor: { value: new Vector3(1, 0.85, 0.66) },
        uGiKitchenColor: { value: new Vector3(1, 0.85, 0.66) },
        uGiMoonColor: { value: new Vector3(1.0, 1.0, 1.0) },
        uGiLoaded: { value: 0.0 },
        uGiRange: { value: GI_RANGE },
        uGiStrength: { value: 1.22 },
        uGiAoStrength: { value: 0.84 }
    };

    const dispose = () => {
        stub.dispose?.();
    };

    return { uniforms, dispose };
}

export function disposeApartmentGiTextures() {
    for (const tex of giTextureCache.values()) {
        tex?.dispose?.();
    }
    giTextureCache.clear();
    giInFlight.clear();
    giLoader = null;
}

const VERT_PARS = /* glsl */ `
varying vec3 vGiWorldPos;
varying vec3 vGiWorldNormal;
`;

const VERT_BODY = /* glsl */ `
vec4 giWp = vec4( transformed, 1.0 );
vec3 giWn = objectNormal;
#ifdef USE_INSTANCING
    giWp = instanceMatrix * giWp;
    giWn = mat3( instanceMatrix ) * giWn;
#endif
giWp = modelMatrix * giWp;
vGiWorldPos = giWp.xyz;
vGiWorldNormal = normalize( mat3( modelMatrix ) * giWn );
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uGiAtlas;
uniform vec3 uGiLivingColor;
uniform vec3 uGiStudyColor;
uniform vec3 uGiKitchenColor;
uniform vec3 uGiMoonColor;
uniform float uGiLoaded;
uniform float uGiRange;
uniform float uGiStrength;
uniform float uGiAoStrength;
uniform float uGiLocalScale;
uniform float uGiLocalAo;
varying vec3 vGiWorldPos;
varying vec3 vGiWorldNormal;

vec2 computeApartmentGiUv( vec3 wp, vec3 wn ) {
    const float PAD = 0.0078125; // 8.0 / 1024.0
    float tx = clamp( ( wp.x + 5.88 ) / 11.76, 0.0, 1.0 );
    float tz = clamp( ( wp.z + 4.13 ) / 8.26, 0.0, 1.0 );
    float ty = clamp( wp.y / 2.70, 0.0, 1.0 );
    vec3 an = abs( wn );

    if ( an.y >= an.x && an.y >= an.z ) {
        if ( wn.y >= 0.0 ) {
            // Floor chart: [0..0.5] x [0.5..1.0]
            return vec2( mix( 0.0 + PAD, 0.5 - PAD, tx ), mix( 0.5 + PAD, 1.0 - PAD, tz ) );
        } else {
            // Ceiling chart: [0.5..1.0] x [0.5..1.0]
            return vec2( mix( 0.5 + PAD, 1.0 - PAD, tx ), mix( 0.5 + PAD, 1.0 - PAD, tz ) );
        }
    } else if ( an.z >= an.x ) {
        if ( wn.z >= 0.0 ) {
            // North wall (faces +Z): [0..0.5] x [0.25..0.5]
            return vec2( mix( 0.0 + PAD, 0.5 - PAD, tx ), mix( 0.25 + PAD, 0.5 - PAD, ty ) );
        } else {
            // South wall (faces -Z): [0.5..1.0] x [0.25..0.5]
            return vec2( mix( 0.5 + PAD, 1.0 - PAD, tx ), mix( 0.25 + PAD, 0.5 - PAD, ty ) );
        }
    } else {
        if ( wn.x >= 0.0 ) {
            // West wall (faces +X): [0..0.5] x [0..0.25]
            return vec2( mix( 0.0 + PAD, 0.5 - PAD, tz ), mix( 0.0 + PAD, 0.25 - PAD, ty ) );
        } else {
            // East wall (faces -X): [0.5..1.0] x [0..0.25]
            return vec2( mix( 0.5 + PAD, 1.0 - PAD, tz ), mix( 0.0 + PAD, 0.25 - PAD, ty ) );
        }
    }
}
`;

const FRAG_APPLY = /* glsl */ `
if ( uGiLoaded > 0.5 ) {
    vec2 giUv = computeApartmentGiUv( vGiWorldPos, normalize( vGiWorldNormal ) );
    vec2 uvAo      = vec2( giUv.x * 0.5, giUv.y );
    vec2 uvLiving  = vec2( 0.50 + giUv.x * 0.25, 0.50 + giUv.y * 0.50 );
    vec2 uvStudy   = vec2( 0.75 + giUv.x * 0.25, 0.50 + giUv.y * 0.50 );
    vec2 uvKitchen = vec2( 0.50 + giUv.x * 0.25, giUv.y * 0.50 );
    vec2 uvMoon    = vec2( 0.75 + giUv.x * 0.25, giUv.y * 0.50 );

    float cyclesAo = texture2D( uGiAtlas, uvAo ).r;
    float aoTerm = mix( 1.0, cyclesAo, uGiAoStrength * uGiLocalAo );

    vec3 cyclesGi =
        texture2D( uGiAtlas, uvLiving ).rgb  * uGiLivingColor  +
        texture2D( uGiAtlas, uvStudy ).rgb   * uGiStudyColor   +
        texture2D( uGiAtlas, uvKitchen ).rgb * uGiKitchenColor +
        texture2D( uGiAtlas, uvMoon ).rgb    * uGiMoonColor;
    cyclesGi *= uGiRange * uGiStrength * uGiLocalScale;

    reflectedLight.indirectDiffuse =
        ( reflectedLight.indirectDiffuse * 0.16 + diffuseColor.rgb * cyclesGi ) * aoTerm;
    reflectedLight.directDiffuse *= mix( 1.0, cyclesAo, 0.26 * uGiLocalAo );

    #if defined( USE_ENVMAP ) && defined( STANDARD )
        float giDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
        reflectedLight.indirectSpecular *= computeSpecularOcclusion( giDotNV, aoTerm, material.roughness );
    #endif
    #if defined( USE_CLEARCOAT )
        clearcoatSpecularIndirect *= aoTerm;
    #endif
    #if defined( USE_SHEEN )
        sheenSpecularIndirect *= aoTerm;
    #endif
}
`;

const _giOnBeforeCompile = function (shader, renderer) {
    const prev = this.userData?.__giPrevOnBeforeCompile;
    if (typeof prev === 'function') {
        prev.call(this, shader, renderer);
    }
    const giUniforms = this.userData?.__giUniforms;
    if (!giUniforms) return;
    Object.assign(shader.uniforms, giUniforms, {
        uGiLocalScale: { value: this.userData.__giScale ?? 1.0 },
        uGiLocalAo: { value: this.userData.__giAoScale ?? 1.0 }
    });

    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`);

    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${FRAG_APPLY}`);
};

/**
 * Injects the single-sampler Cycles multi-zone GI + AO hook into a MeshStandardMaterial
 * or MeshPhysicalMaterial without breaking instancing, normal maps, or PBR shading.
 * Keeps giScale/aoScale strictly as runtime uniforms (never in customProgramCacheKey)
 * so all compatible shell materials share one compiled WebGL program.
 */
export function attachCyclesGiToMaterial(
    material,
    giUniforms,
    { giScale = 1.0, aoScale = 1.0 } = {}
) {
    if (!material || !giUniforms) return material;

    material.userData = material.userData || {};
    material.userData.__giUniforms = giUniforms;
    material.userData.__giScale = giScale;
    material.userData.__giAoScale = aoScale;
    if (
        typeof material.onBeforeCompile === 'function' &&
        material.onBeforeCompile !== _giOnBeforeCompile
    ) {
        material.userData.__giPrevOnBeforeCompile = material.onBeforeCompile;
    }
    material.onBeforeCompile = _giOnBeforeCompile;

    const prevCacheKey =
        typeof material.customProgramCacheKey === 'function'
            ? material.customProgramCacheKey.bind(material)
            : null;
    material.customProgramCacheKey = () =>
        `${prevCacheKey ? prevCacheKey() : ''}|apartment-cycles-gi-v2`;

    return material;
}

/**
 * Asynchronously loads the single packed 2048x1024 Cycles GI mega-atlas (browser-only)
 * and activates `giUniforms.uGiLoaded = 1.0` upon decode.
 */
export function loadApartmentGiMaps({
    giUniforms = null,
    onReady = null,
    onTextureReady = null
} = {}) {
    if (!giUniforms || isNodeLikeEnv()) return;

    const url = resolveApartmentTextureUrl(GI_ATLAS_FILENAME);
    const applyLoaded = (tex) => {
        giUniforms.uGiAtlas.value = tex;
        giUniforms.uGiLoaded.value = 1.0;
        onReady?.();
        onTextureReady?.();
    };

    if (giTextureCache.has(url)) {
        applyLoaded(giTextureCache.get(url));
        return;
    }

    if (giInFlight.has(url)) {
        giInFlight.get(url).push(applyLoaded);
        return;
    }

    if (!giLoader) {
        giLoader = new TextureLoader();
    }

    giInFlight.set(url, [applyLoaded]);

    try {
        giLoader.load(
            url,
            (tex) => {
                tex.colorSpace = SRGBColorSpace;
                tex.wrapS = ClampToEdgeWrapping;
                tex.wrapT = ClampToEdgeWrapping;
                tex.minFilter = LinearFilter;
                tex.magFilter = LinearFilter;
                tex.generateMipmaps = false;
                tex.needsUpdate = true;
                giTextureCache.set(url, tex);
                const pending = giInFlight.get(url) || [];
                giInFlight.delete(url);
                for (const cb of pending) cb(tex);
            },
            undefined,
            () => {
                giInFlight.delete(url);
            }
        );
    } catch {
        giInFlight.delete(url);
    }
}

/**
 * Updates live linear zone GI weights in `giUniforms` from the active Three.js
 * lights so every Kelvin change, hex tint, zone toggle, fade, and studio rig
 * preset re-lights the baked Cycles multi-bounce GI in real time.
 */
export function syncGiUniformsFromZones(giUniforms, zones, lightingSystem = null) {
    if (!giUniforms || !zones) return;

    const zoneUniformMap = [
        ['living', giUniforms.uGiLivingColor?.value],
        ['study', giUniforms.uGiStudyColor?.value],
        ['kitchen', giUniforms.uGiKitchenColor?.value]
    ];

    for (const [zoneId, targetVec] of zoneUniformMap) {
        if (!targetVec) continue;
        const zoneLights = zones[zoneId]?.lights || [];
        let baseWeight = 0;
        let rAcc = 0;
        let gAcc = 0;
        let bAcc = 0;

        for (const entry of zoneLights) {
            const light = entry?.light;
            if (!light) continue;
            const roleWeight = entry.role === 'accent' ? 0.15 : 1.0;
            const baseI = Math.max(0.001, Number(entry.baseIntensity) || 1);
            baseWeight += baseI * roleWeight;

            if (light.visible === false || !(light.intensity > 0)) continue;
            const curI = Math.max(0, Number(light.intensity) || 0) * roleWeight;
            rAcc += (light.color?.r ?? 1) * curI;
            gAcc += (light.color?.g ?? 1) * curI;
            bAcc += (light.color?.b ?? 1) * curI;
        }

        if (baseWeight > 1e-5) {
            targetVec.set(rAcc / baseWeight, gAcc / baseWeight, bAcc / baseWeight);
        } else {
            targetVec.set(0, 0, 0);
        }
    }

    // Add soft linear studio-rig indirect bounce onto the central living GI chart
    const livingVec = giUniforms.uGiLivingColor?.value;
    if (livingVec && lightingSystem) {
        const rigLights = lightingSystem.getLights?.() || [];
        let rr = 0;
        let rg = 0;
        let rb = 0;
        for (const light of rigLights) {
            if (!light || light.visible === false || !(light.intensity > 0)) continue;
            const w = Math.min(light.intensity, 12) * 0.04;
            rr += (light.color?.r ?? 1) * w;
            rg += (light.color?.g ?? 1) * w;
            rb += (light.color?.b ?? 1) * w;
        }
        livingVec.x += rr;
        livingVec.y += rg;
        livingVec.z += rb;
    }

    if (giUniforms.uGiMoonColor?.value) {
        giUniforms.uGiMoonColor.value.set(1.0, 1.0, 1.0);
    }
}
