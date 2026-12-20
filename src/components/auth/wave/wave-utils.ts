/**
 * Pure helpers for the wave sign-in (WaveAuthShell). The hero's ribbons are
 * sine bands drawn two periods wide, so sliding a layer left by half its
 * width loops without a seam.
 */

export type WaveLayer = {
	/** Where the wave's middle sits, as a share of the hero's height (0 top, 1 bottom). */
	baseline: number;
	/** Peak height as a share of the hero's height. */
	amplitude: number;
	/** Phase in turns (0 to 1), so neighbouring ribbons do not line up. */
	phase: number;
};

/** viewBox width of one period; the drawn path is two periods wide. */
export const WAVE_PERIOD = 720;
export const WAVE_HEIGHT = 400;
const STEPS = 48;

/**
 * Closed path filling from the top edge down to a sine curve, two periods
 * wide (viewBox `0 0 1440 400`). Layers stacked from the deepest to the
 * shallowest leave coloured ribbons between their curves.
 */
export function waveFromTop(layer: WaveLayer): string {
	const points: string[] = [];
	const width = WAVE_PERIOD * 2;
	const steps = STEPS * 2;
	for (let i = 0; i <= steps; i++) {
		const x = (width * i) / steps;
		const angle = (x / WAVE_PERIOD + layer.phase) * Math.PI * 2;
		const y = (layer.baseline + Math.sin(angle) * layer.amplitude) * WAVE_HEIGHT;
		points.push(`${round(x)} ${round(y)}`);
	}
	return `M0 0 L${points.join(" L")} L${width} 0 Z`;
}

/** Same curve, filled from the curve down to the bottom edge (the hero's white lip). */
export function waveFromBottom(layer: WaveLayer): string {
	const top = waveFromTop(layer);
	const width = WAVE_PERIOD * 2;
	return top.replace(/^M0 0 L/, "M0 " + WAVE_HEIGHT + " L").replace(new RegExp(`L${width} 0 Z$`), `L${width} ${WAVE_HEIGHT} Z`);
}

/** The ribbons from back to front: each is drawn over the one before it. */
export const HERO_LAYERS: WaveLayer[] = [
	{ baseline: 0.86, amplitude: 0.07, phase: 0.1 },
	{ baseline: 0.74, amplitude: 0.08, phase: 0.22 },
	{ baseline: 0.62, amplitude: 0.09, phase: 0.31 },
	{ baseline: 0.5, amplitude: 0.1, phase: 0.42 },
	{ baseline: 0.36, amplitude: 0.1, phase: 0.55 },
];

export const LIP_LAYER: WaveLayer = { baseline: 0.62, amplitude: 0.2, phase: 0.58 };

/** Scalloped badge behind the success check: a circle with `lobes` soft bumps, in a 0..100 box. */
export function scallopPath(lobes = 8, depth = 0.08): string {
	const points: string[] = [];
	const steps = lobes * 12;
	for (let i = 0; i <= steps; i++) {
		const angle = (i / steps) * Math.PI * 2;
		const radius = 46 * (1 - depth + depth * Math.cos(angle * lobes));
		points.push(`${round(50 + Math.cos(angle) * radius)} ${round(50 + Math.sin(angle) * radius)}`);
	}
	return `M${points.join(" L")} Z`;
}

/** Keeps only digits and the first `length` of them: what the six code boxes show. */
export function otpDigits(value: string, length = 6): string {
	return value.replace(/\D/g, "").slice(0, length);
}

function round(value: number): number {
	return Math.round(value * 10) / 10;
}
