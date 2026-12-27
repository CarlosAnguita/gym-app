/* Calentamiento articular: checklist local, fuera de workouts.json. */
(function (root) {
  'use strict';
  var TORSO = [
    { id: 'wu_torso_quadruped', name: 'Movilidad torácica en cuadrupedia («enhebrar la aguja»)', rx: '2×6–8/lado', hint: 'En cuadrupedia, pasa un brazo por debajo del otro y rota el torso. Vuelve despacio.' },
    { id: 'wu_torso_scapular', name: 'Círculos/retracciones escapulares en barra de dominadas', rx: '2×8–10', hint: 'Cuelga con brazos rectos, sin doblar codos. Junta y separa las escápulas; si puedes, dibuja círculos suaves.' },
    { id: 'wu_torso_er', name: 'Rotación externa de hombro tumbado de lado', rx: '2×12–15/brazo', hint: 'Tumbado de lado, mancuerna de 4 kg. Codo pegado al costado; rota el antebrazo hacia arriba sin despegar el codo.' },
    { id: 'wu_torso_ytw', name: 'Y-T-W inclinado', rx: '2×8 por letra', hint: 'Sin peso o disco 1,25–2,5 kg. Pecho apoyado o torso inclinado: dibuja Y, T y W con pulgares arriba.' },
    { id: 'wu_torso_wrist', name: 'Movilidad suave de muñecas y dedos sin carga', rx: '60–90 s', hint: 'Círculos suaves y abrir/cerrar el puño. No fuerces la extensión: cuidado con el túnel carpiano.' }
  ];
  var PIERNA = [
    { id: 'wu_pierna_knee_wall', name: 'Movilidad de tobillo contra rack/pared (knee-to-wall)', rx: '2×10–12/pierna', hint: 'Talón pegado al suelo. Lleva la rodilla hacia la pared o el rack sin despegar el talón.' },
    { id: 'wu_pierna_9090', name: '90/90 de cadera sentado', rx: '2×6–8 cambios/lado', hint: 'Sentado, ambas rodillas a 90°. Cambia de lado con control, sin forzar la zona lumbar.' },
    { id: 'wu_pierna_squat', name: 'Sentadilla profunda asistida agarrado al rack', rx: '2×8', hint: 'Agárrate al rack, baja a sentadilla profunda y mantén 2 s abajo. Sube sin tirones.' },
    { id: 'wu_pierna_bridge', name: 'Puente de glúteo sin peso', rx: '2×12–15', hint: 'Tumbado, empuja la cadera arriba y pausa 2 s. Aprieta glúteo sin arquear la lumbar.' },
    { id: 'wu_pierna_deadbug', name: 'Dead bug o bird-dog', rx: '2×6–8/lado', hint: 'Dead bug: lumbar pegada al suelo, brazo y pierna contrarios. Bird-dog: a cuatro patas, brazo y pierna contrarios sin rotar la cadera.' }
  ];
  function kindOf(sessionType) {
    return (sessionType === 'pierna_a' || sessionType === 'pierna_b') ? 'pierna' : 'torso';
  }
  function itemsFor(sessionType) { return kindOf(sessionType) === 'pierna' ? PIERNA : TORSO; }
  function titleFor(sessionType) {
    return kindOf(sessionType) === 'pierna' ? 'Calentamiento articular · pierna' : 'Calentamiento articular · torso';
  }
  root.GymWarmup = { TORSO: TORSO, PIERNA: PIERNA, kindOf: kindOf, itemsFor: itemsFor, titleFor: titleFor, DURATION: '~8–10 min' };
})(typeof globalThis !== 'undefined' ? globalThis : window);
