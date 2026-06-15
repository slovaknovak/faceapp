// retargeter.js
// Generický retargeting core: štandardné blendshapes (ARKit) + head pose -> parametre avatara.
// Avatar-agnostický. Pre iný typ avatara stačí iný `config` a iný `adapter`.

/**
 * Vytvorí retargeter.
 * @param {Object} config   mapovanie cieľový_param -> { expr, scale, clamp, smooth }
 * @param {Object} adapter  { set(paramId, value) } - vie ZAPÍSAŤ hodnotu do konkrétneho modelu
 */
export function createRetargeter(config, adapter) {
  const smoothed = {};   // vyhladené hodnoty z minulého framu
  let neutral = null;    // kalibračná baseline (pokojová tvár)

  // Odmeraj pokojovú tvár; tieto hodnoty sa budú odpočítavať.
  function calibrate(bs) {
    neutral = { ...bs };
  }

  function removeNeutral(bs) {
    if (!neutral) return bs;
    const out = {};
    for (const k in bs) out[k] = bs[k] - (neutral[k] ?? 0);
    return out;
  }

  /**
   * Zavolaj každý frame.
   * @param {Object} rawBs  blendshapes z capture, napr. { jawOpen: 0.4, eyeBlinkLeft: 0.1, ... }
   * @param {Object} head   { yaw, pitch, roll } v rozsahu cca -1..1
   */
  function update(rawBs, head = {}) {
    const bs = {
      ...removeNeutral(rawBs),
      headYaw: head.yaw ?? 0,
      headPitch: head.pitch ?? 0,
      headRoll: head.roll ?? 0,
    };

    for (const paramId in config) {
      const c = config[paramId];

      let v = c.expr(bs);                       // 1) vyhodnoť výraz
      if (c.scale != null) v *= c.scale;         // 2) škáluj do rozsahu modelu
      if (c.clamp) {                             // 3) orež do platného rozsahu
        v = Math.max(c.clamp[0], Math.min(c.clamp[1], v));
      }

      // 4) smoothing: 0 = okamžite, blízko 1 = veľmi plynulé
      const s = c.smooth ?? 0;
      const prev = smoothed[paramId] ?? v;
      v = prev + (v - prev) * (1 - s);
      smoothed[paramId] = v;

      adapter.set(paramId, v);                  // 5) zapíš do modelu
    }
  }

  return { update, calibrate };
}

// --- Adapter pre Live2D (pixi-live2d-display / Cubism SDK for Web) ---
export const live2dAdapter = (model) => ({
  set: (id, v) => model.internalModel.coreModel.setParameterValueById(id, v),
});

// --- Default config proti ŠTANDARDNÝM Cubism parametrom (funguje bez tvojho modelu) ---
export const standardLive2DConfig = {
  ParamMouthOpenY: { expr: b => b.jawOpen,                                  clamp: [0, 1],    smooth: 0.3 },
  ParamMouthForm:  { expr: b => (b.mouthSmileLeft || 0) - (b.mouthPucker || 0), clamp: [-1, 1], smooth: 0.3 },
  ParamEyeLOpen:   { expr: b => 1 - (b.eyeBlinkLeft  || 0),                 clamp: [0, 1],    smooth: 0.2 },
  ParamEyeROpen:   { expr: b => 1 - (b.eyeBlinkRight || 0),                 clamp: [0, 1],    smooth: 0.2 },
  ParamEyeBallX:   { expr: b => (b.eyeLookOutRight || 0) - (b.eyeLookInRight || 0), clamp: [-1, 1], smooth: 0.3 },
  ParamEyeBallY:   { expr: b => (b.eyeLookUpRight  || 0) - (b.eyeLookDownRight || 0), clamp: [-1, 1], smooth: 0.3 },
  ParamAngleX:     { expr: b => b.headYaw,   scale: 30, clamp: [-30, 30],   smooth: 0.4 },
  ParamAngleY:     { expr: b => b.headPitch, scale: 30, clamp: [-30, 30],   smooth: 0.4 },
  ParamAngleZ:     { expr: b => b.headRoll,  scale: 30, clamp: [-30, 30],   smooth: 0.4 },
};

/* --- Použitie ---
import { createRetargeter, live2dAdapter, standardLive2DConfig } from './retargeter.js';

const rt = createRetargeter(standardLive2DConfig, live2dAdapter(model));

// raz, keď používateľ sedí pokojne pred kamerou:
rt.calibrate(currentBlendshapes);

// každý frame z MediaPipe:
rt.update(blendshapes, { yaw, pitch, roll });
*/
