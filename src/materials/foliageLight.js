// How sunlight falls on foliage and how leaf cards turn. One source for the viewport leaf material, the impostor and the
// exported Godot shaders: the functions are plain GLSL that is also valid Godot shading language.
//
// A crown built from a few hundred cards cannot shadow itself the way a real one with a hundred
// thousand leaves does, so the amount of sun comes from the canopy-blended normal (SpeedTree's
// approach): the far side of the crown is in shade, with a soft terminator. Which colour the sun
// then has is decided per leaf, as in Unreal's Two Sided Foliage model: a leaf seen on its lit
// face reflects, a leaf seen on its far face glows with the light that passed through it.
// Caldera's scene shader lights foliage the same way (wrap, face-side transmission, lifted and
// floored shadows), so the viewport shows what the engine will.

export const FOLIAGE_LIGHT = /* glsl */ `
// Sun on a leaf, relative to Lambert. x: reflected by the face we look at, y: shining through
// from the far face (stronger toward the light). NoL uses the canopy-blended shading normal.
vec2 botanica_foliage_light(float NoL, float through, float VoL) {
	// wrapped, and never fully dark: light scatters on through the crown
	float sun = mix(0.25, 1.0, clamp((NoL + 0.35) / 1.35, 0.0, 1.0));
	// light that shines through reaches further around the crown than light that is reflected
	float sun_through = mix(0.45, 1.0, clamp((NoL + 0.7) / 1.7, 0.0, 1.0));
	float toward = clamp(-VoL, 0.0, 1.0);
	return vec2(sun * (1.0 - through), sun_through * through * (0.6 + 1.4 * toward * toward));
}

// 0: the lit face of the card is the one we see. 1: we see its far face.
// face is the card's geometric normal, turned toward the viewer.
float botanica_through(vec3 face, vec3 light) {
	return 1.0 - smoothstep(-0.15, 0.15, dot(face, light));
}

// The impostor has no single card: the share of leaves seen on their far face grows with the
// angle between view and light.
float botanica_through_crown(float VoL) {
	return 0.5 - 0.5 * VoL;
}

// Opens a leaf card a little toward the viewer, so a crown shows leaf faces instead of card
// edges (SpeedTree's camera-facing leaves, kept mild: the card keeps its own tilt and roll, and
// the turn stays small enough that the leaves do not visibly swivel while the camera moves).
// dP: vertex offset from the card's pivot, n0: the flat card normal, V: direction to the viewer.
// The shear moves the half of the card that lies toward the viewer back along the normal, which
// tips the normal toward the viewer: dot(normal, V) grows from c to c + k * (1 - c * c).
// A card seen exactly edge-on stays as it is (and fades out), so nothing flips while orbiting.
vec3 botanica_puff(vec3 dP, vec3 n0, vec3 V, float puff) {
	float c = dot(n0, V);
	float k = puff * 0.8 * (1.0 - abs(c)) * clamp(c * 5.0, -1.0, 1.0);
	return (dP - n0 * (dot(dP, V) * k)) * inversesqrt(1.0 + 0.5 * k * k * (1.0 - c * c));
}

// Colour of the light that passed through a leaf, relative to its albedo: green and yellow pass,
// blue and red are absorbed (pigment is the material's translucent colour).
vec3 botanica_transmission_tint(vec3 pigment) {
	return mix(vec3(1.0), sqrt(pigment), 0.8) * 2.4;
}
`;

// Leaves let part of the sun through to the ones behind them: a shadow cast on foliage keeps
// this share of the light, so the shade inside a crown is soft instead of black.
export const LEAF_SHADOW_FLOOR = 0.22;

// A leaf card stands for a shell of foliage about a third of a card thick. Looking up its shadow
// that far out along the canopy normal (in meters) keeps a card from shadowing itself and its
// direct neighbours, which lie at grazing angles to the sun, while other boughs still shade it.
export const leafShadowLift = (cardSize = 0.5) => Math.min(0.45, Math.max(0.05, cardSize * 0.3));
