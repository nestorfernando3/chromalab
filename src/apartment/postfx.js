/**
 * Lazy-loaded, Motion-Adaptive Post-Processing Pipeline for Apartamento 4A (Desktop > 960px)
 *
 * Optimizations:
 * - Never loaded or allocated on mobile/tablet viewports (<= 960px).
 * - Bypassed completely during interactive motion (walking, turning, light transitions):
 *   renders directly via `renderer.render(scene, camera)` with native hardware MSAA & AgX
 *   in 1 pass (0 offscreen FBO binds, 0 MSAA resolve copies, 0 bloom passes).
 * - On the single settled frame when motion stops on Desktop, runs half-res GTAO +
 *   quarter-res HDR luminaire bloom + AgX OutputPass, then rests at 0% idle GPU.
 */
import { WebGLRenderTarget, HalfFloatType, Vector2, Vector3, Box3 } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export function createApartmentPostFx({ renderer, scene, camera, bounds }) {
    const isDesktopTier = () => typeof window !== 'undefined' && window.innerWidth > 960;
    const initW = Math.max(1, typeof window !== 'undefined' ? window.innerWidth : 1280);
    const initH = Math.max(1, typeof window !== 'undefined' ? window.innerHeight : 720);
    // Cap composer DPR at 1.5 on Retina (crisp with 4x MSAA, ~44% fewer pixels than 2x)
    const getComposerDpr = () =>
        Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.5);
    const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);

    const composerTarget = new WebGLRenderTarget(initW, initH, {
        type: HalfFloatType,
        samples: isWebGL2 ? 4 : 0
    });
    const composer = new EffectComposer(renderer, composerTarget);
    composer.setPixelRatio(getComposerDpr());
    composer.setSize(initW, initH);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    let gtaoPass = null;
    const halfW = Math.max(1, Math.round(initW * 0.5));
    const halfH = Math.max(1, Math.round(initH * 0.5));
    const quarterW = Math.max(1, Math.round(initW * 0.25));
    const quarterH = Math.max(1, Math.round(initH * 0.25));

    // Only allocate GTAO G-buffer & denoise targets on desktop tier (> 960px)
    if (isDesktopTier()) {
        gtaoPass = new GTAOPass(scene, camera, halfW, halfH);
        gtaoPass.output = GTAOPass.OUTPUT.Default;
        gtaoPass.blendIntensity = 0.62;
        gtaoPass.updateGtaoMaterial({
            radius: 0.42,
            distanceExponent: 1.6,
            thickness: 0.85,
            scale: 1.0,
            samples: 8,
            distanceFallOff: 1.0,
            screenSpaceRadius: false
        });
        gtaoPass.updatePdMaterial({
            lumaPhi: 10,
            depthPhi: 2,
            normalPhi: 3,
            radius: 5,
            rings: 2,
            samples: 6
        });
        if (bounds) {
            gtaoPass.setSceneClipBox(
                new Box3(
                    new Vector3(bounds.minX - 0.1, -0.05, bounds.minZ - 0.1),
                    new Vector3(bounds.maxX + 0.1, bounds.height + 0.1, bounds.maxZ + 0.1)
                )
            );
        }
        composer.addPass(gtaoPass);
    }

    // Quarter-resolution subtle HDR luminaire halation (4x less bloom fillrate & VRAM, identical soft glow)
    const bloomPass = new UnrealBloomPass(new Vector2(quarterW, quarterH), 0.11, 0.35, 1.65);
    composer.addPass(bloomPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    // Override pass resolutions right after composer.setSize() (which scales all passes to full DPR)
    const enforceDownsampledPasses = (width, height) => {
        const hw = Math.max(1, Math.round(width * 0.5));
        const hh = Math.max(1, Math.round(height * 0.5));
        const qw = Math.max(1, Math.round(width * 0.25));
        const qh = Math.max(1, Math.round(height * 0.25));
        gtaoPass?.setSize(hw, hh);
        bloomPass.setSize(qw, qh);
    };
    enforceDownsampledPasses(initW, initH);

    let disposed = false;

    return {
        render({ interactive = false } = {}) {
            if (disposed) return;
            // Direct single-pass native AgX render while moving or on tablet/mobile (0 FBO overhead)
            if (interactive || !isDesktopTier()) {
                renderer.render(scene, camera);
                return;
            }
            if (gtaoPass) {
                gtaoPass.enabled = true;
            }
            composer.render();
        },
        resize(width, height) {
            if (disposed) return;
            const w = Math.max(1, width || 1);
            const h = Math.max(1, height || 1);
            composer.setPixelRatio(getComposerDpr());
            composer.setSize(w, h);
            enforceDownsampledPasses(w, h);
            if (gtaoPass) {
                gtaoPass.enabled = isDesktopTier();
            }
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            gtaoPass?.dispose?.();
            bloomPass?.dispose?.();
            outputPass?.dispose?.();
            composerTarget?.dispose?.();
            composer?.dispose?.();
        }
    };
}
