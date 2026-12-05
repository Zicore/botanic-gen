import { WebGLRenderer } from 'three';

/** Request the actual rendering context once. Browsers can deny it even when WebGL 2 exists. */
export function tryCreateRenderer(options) {
  const canvas = document.createElement('canvas');
  try {
    const context = canvas.getContext('webgl2', options);
    return context ? new WebGLRenderer({ ...options, canvas, context }) : null;
  } catch (error) {
    console.warn('WebGL 2 initialization failed.', error);
    return null;
  }
}
